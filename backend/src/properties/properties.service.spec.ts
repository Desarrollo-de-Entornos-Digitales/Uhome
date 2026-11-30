import { Test, TestingModule } from '@nestjs/testing';

import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';

import { getRepositoryToken } from '@nestjs/typeorm';

import { PropertiesService } from './properties.service.js';
import { Property } from './property.entity.js';
import { PropertyType } from '../property-types/property-type.entity.js';
import { CreatePropertyDto } from './dto/create-property.dto.js';
import { UpdatePropertyDto } from './dto/update-property.dto.js';

describe('PropertiesService', () => {
  let service: PropertiesService;

  const propertyRepository = {
    create: vi.fn(),
    save: vi.fn(),
    find: vi.fn(),
    findOne: vi.fn(),
    findOneBy: vi.fn(),
    remove: vi.fn(),
  };

  const propertyTypeRepository = {
    findOneBy: vi.fn(),
  };

  const owner = {
    userId: 5,
    email: 'dueno@test.com',
    role: 'landlord',
  };

  const otherLandlord = {
    userId: 6,
    email: 'otro@test.com',
    role: 'landlord',
  };

  const admin = {
    userId: 9,
    email: 'admin@test.com',
    role: 'admin',
  };

  const validDto: CreatePropertyDto = {
    name: 'Apartamento de prueba',
    description: 'Cerca del campus',
    address: 'Calle 1 # 2-3',
    price: 800000,
    propertyTypeId: 1,
    distanceToCampus: 500,
  };

  beforeEach(async () => {
    vi.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PropertiesService,
        {
          provide: getRepositoryToken(Property),
          useValue: propertyRepository,
        },
        {
          provide: getRepositoryToken(PropertyType),
          useValue: propertyTypeRepository,
        },
      ],
    }).compile();

    service = module.get<PropertiesService>(PropertiesService);
  });

  it('debe estar definido', () => {
    expect(service).toBeDefined();
  });

  describe('create', () => {
    it('debe crear una propiedad correctamente', async () => {
      const dto = {
        ...validDto,
        id: 99,
        ownerId: 99,
      } as CreatePropertyDto;

      const propertyType = { id: 1 };
      const property = { id: 10, propertyTypeId: 1 };

      propertyTypeRepository.findOneBy.mockResolvedValue(propertyType);
      propertyRepository.create.mockReturnValue(property);
      propertyRepository.save.mockResolvedValue(property);
      propertyRepository.findOne.mockResolvedValue(property);

      await expect(service.create(dto, 5)).resolves.toEqual(property);

      expect(propertyRepository.create).toHaveBeenCalledWith({
        ...validDto,
        available: true,
        ownerId: 5,
      });

      expect(propertyRepository.save).toHaveBeenCalledWith(property);

      expect(propertyRepository.findOne).toHaveBeenCalledWith({
        where: { id: 10 },
        relations: { amenities: true, propertyType: true },
      });
    });

    it('debe fallar si no se envía propertyTypeId', async () => {
      await expect(
        service.create(
          {
            ...validDto,
            propertyTypeId: undefined,
          } as unknown as CreatePropertyDto,
          5,
        ),
      ).rejects.toThrow(BadRequestException);

      expect(propertyRepository.save).not.toHaveBeenCalled();
    });

    it('debe fallar si la latitud está fuera del rango permitido', async () => {
      await expect(
        service.create({ ...validDto, latitude: 100 }, 5),
      ).rejects.toThrow(BadRequestException);

      expect(propertyRepository.save).not.toHaveBeenCalled();
    });

    it('debe fallar si la longitud está fuera del rango permitido', async () => {
      await expect(
        service.create({ ...validDto, longitude: 200 }, 5),
      ).rejects.toThrow(BadRequestException);

      expect(propertyRepository.save).not.toHaveBeenCalled();
    });

    it('debe fallar si el tipo de propiedad no existe', async () => {
      propertyTypeRepository.findOneBy.mockResolvedValue(null);

      await expect(
        service.create({ ...validDto, propertyTypeId: 999 }, 5),
      ).rejects.toThrow(NotFoundException);

      expect(propertyRepository.save).not.toHaveBeenCalled();
    });
  });

  describe('validaciones', () => {
    it.each([
      ['name', ''],
      ['address', null],
      ['price', 0],
      ['price', 1.5],
      ['price', '800000'],
      ['distanceToCampus', -1],
    ])('debe rechazar %s con valor %s', async (field, value) => {
      propertyTypeRepository.findOneBy.mockResolvedValue({ id: 1 });

      await expect(
        service.create({ ...validDto, [field]: value } as any, 5),
      ).rejects.toThrow(BadRequestException);

      expect(propertyRepository.save).not.toHaveBeenCalled();
    });
  });

  describe('findMine', () => {
    it('debe devolver solo las propiedades del usuario', async () => {
      propertyRepository.find.mockResolvedValue([
        { id: 1, ownerId: 5 },
      ]);

      await service.findMine(5);

      expect(propertyRepository.find).toHaveBeenCalledWith({
        where: { ownerId: 5 },
        relations: { amenities: true, propertyType: true },
        order: { id: 'ASC' },
      });
    });
  });

  describe('dueño de la propiedad', () => {
    it('debe impedir que otro arrendador edite o elimine', async () => {
      propertyRepository.findOneBy.mockResolvedValue({
        id: 1,
        ownerId: 5,
      });

      await expect(
        service.update(1, { available: false }, otherLandlord),
      ).rejects.toThrow(ForbiddenException);

      await expect(
        service.remove(1, otherLandlord),
      ).rejects.toThrow(ForbiddenException);

      expect(propertyRepository.save).not.toHaveBeenCalled();
      expect(propertyRepository.remove).not.toHaveBeenCalled();
    });

    it('debe impedir que un arrendador edite una propiedad sin dueño', async () => {
      propertyRepository.findOneBy.mockResolvedValue({
        id: 1,
        ownerId: null,
      });

      await expect(
        service.update(1, { available: false }, owner),
      ).rejects.toThrow(ForbiddenException);
    });

    it('debe permitir que el administrador edite cualquier propiedad', async () => {
      const property = {
        id: 1,
        ownerId: 5,
        available: true,
      };

      propertyRepository.findOneBy.mockResolvedValue(property);
      propertyRepository.findOne.mockResolvedValue(property);

      await service.update(1, { available: false }, admin);

      expect(propertyRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({
          available: false,
          ownerId: 5,
        }),
      );
    });

    it('debe ignorar id y ownerId enviados por el cliente', async () => {
      const property = {
        id: 1,
        ownerId: 5,
      };

      propertyRepository.findOneBy.mockResolvedValue(property);
      propertyRepository.findOne.mockResolvedValue(property);

      await service.update(
        1,
        { id: 2, ownerId: 6, price: 900000 } as any,
        owner,
      );

      expect(propertyRepository.save).toHaveBeenCalledWith({
        id: 1,
        ownerId: 5,
        price: 900000,
      });
    });
  });

  describe('findAll', () => {
    it('debe devolver todas las propiedades', async () => {
      const properties = [{ id: 1 }, { id: 2 }];

      propertyRepository.find.mockResolvedValue(properties);

      await expect(service.findAll()).resolves.toEqual(properties);

      expect(propertyRepository.find).toHaveBeenCalledWith({
        where: {},
        relations: { amenities: true, propertyType: true },
        order: { id: 'ASC' },
      });
    });

    it('debe aplicar filtros de distancia y precio máximo', async () => {
      propertyRepository.find.mockResolvedValue([]);

      await service.findAll({
        maxDistance: 5,
        maxPrice: 1000000,
      });

      const options = propertyRepository.find.mock.calls[0][0];

      expect(options.where.distanceToCampus).toBeDefined();
      expect(options.where.price).toBeDefined();

      expect(options.relations).toEqual({
        amenities: true,
        propertyType: true,
      });
    });
  });

  describe('findOne', () => {
    it('debe devolver una propiedad por su ID', async () => {
      const property = { id: 1 };

      propertyRepository.findOne.mockResolvedValue(property);

      await expect(service.findOne(1)).resolves.toEqual(property);

      expect(propertyRepository.findOne).toHaveBeenCalledWith({
        where: { id: 1 },
        relations: { amenities: true, propertyType: true },
      });
    });

    it('debe fallar si la propiedad no existe', async () => {
      propertyRepository.findOne.mockResolvedValue(null);

      await expect(
        service.findOne(999),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('update', () => {
    it('debe actualizar una propiedad existente', async () => {
      const property = {
        id: 1,
        ownerId: 5,
        name: 'Habitación',
      };

      const updatedProperty = {
        id: 1,
        ownerId: 5,
        name: 'Habitación renovada',
      };

      propertyRepository.findOneBy.mockResolvedValue(property);
      propertyRepository.save.mockResolvedValue(updatedProperty);
      propertyRepository.findOne.mockResolvedValue(updatedProperty);

      await expect(
        service.update(1, { name: 'Habitación renovada' }, owner),
      ).resolves.toEqual(updatedProperty);

      expect(propertyRepository.save).toHaveBeenCalledWith(
        updatedProperty,
      );
    });

    it('debe fallar si la propiedad que se actualiza no existe', async () => {
      propertyRepository.findOneBy.mockResolvedValue(null);

      await expect(
        service.update(999, {} as UpdatePropertyDto, owner),
      ).rejects.toThrow(NotFoundException);

      expect(propertyRepository.save).not.toHaveBeenCalled();
    });

    it('debe rechazar una latitud fuera del rango permitido al actualizar', async () => {
      propertyRepository.findOneBy.mockResolvedValue({
        id: 1,
        ownerId: 5,
      });

      await expect(
        service.update(1, { latitude: -100 }, owner),
      ).rejects.toThrow(BadRequestException);

      expect(propertyRepository.save).not.toHaveBeenCalled();
    });

    it('debe rechazar un tipo de propiedad inexistente al actualizar', async () => {
      propertyRepository.findOneBy.mockResolvedValue({
        id: 1,
        ownerId: 5,
      });

      propertyTypeRepository.findOneBy.mockResolvedValue(null);

      await expect(
        service.update(1, { propertyTypeId: 999 }, owner),
      ).rejects.toThrow(NotFoundException);

      expect(propertyRepository.save).not.toHaveBeenCalled();
    });
  });

  describe('remove', () => {
    it('debe eliminar una propiedad existente', async () => {
      const property = {
        id: 1,
        ownerId: 5,
      };

      propertyRepository.findOneBy.mockResolvedValue(property);
      propertyRepository.remove.mockResolvedValue(property);

      await expect(
        service.remove(1, owner),
      ).resolves.toEqual({
        message: 'Propiedad eliminada',
      });

      expect(propertyRepository.remove).toHaveBeenCalledWith(property);
    });

    it('debe fallar si la propiedad que se elimina no existe', async () => {
      propertyRepository.findOneBy.mockResolvedValue(null);

      await expect(
        service.remove(999, owner),
      ).rejects.toThrow(NotFoundException);

      expect(propertyRepository.remove).not.toHaveBeenCalled();
    });
  });
});