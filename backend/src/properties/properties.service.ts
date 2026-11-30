import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { InjectRepository } from '@nestjs/typeorm';

import {
  FindOptionsWhere,
  LessThanOrEqual,
  Repository,
} from 'typeorm';

import { Property } from './property.entity.js';
import { PropertyType } from '../property-types/property-type.entity.js';
import { CreatePropertyDto } from './dto/create-property.dto.js';
import { UpdatePropertyDto } from './dto/update-property.dto.js';
import { checkOwnerOrAdmin } from '../auth/ownership.js';
import type { AuthUser } from '../auth/auth-request.interface.js';

const REQUIRED_FIELDS = [
  'name',
  'description',
  'address',
  'price',
  'propertyTypeId',
  'distanceToCampus',
] as const;

@Injectable()
export class PropertiesService {
  constructor(
    @InjectRepository(Property)
    private readonly propertyRepository: Repository<Property>,

    @InjectRepository(PropertyType)
    private readonly propertyTypeRepository: Repository<PropertyType>,
  ) {}

  private async validateData(data: UpdatePropertyDto) {
    for (const field of REQUIRED_FIELDS) {
      if (data[field] === null || data[field] === '') {
        throw new BadRequestException(
          `${field} no puede estar vacío`,
        );
      }
    }

    if (
      data.price !== undefined &&
      (!Number.isInteger(data.price) || data.price < 1)
    ) {
      throw new BadRequestException(
        'price debe ser un entero de 1 o más',
      );
    }

    if (
      data.distanceToCampus !== undefined &&
      (!Number.isInteger(data.distanceToCampus) ||
        data.distanceToCampus < 0)
    ) {
      throw new BadRequestException(
        'distanceToCampus debe ser un entero de 0 o más',
      );
    }

    if (data.latitude !== undefined && data.latitude !== null) {
      if (data.latitude < -90 || data.latitude > 90) {
        throw new BadRequestException(
          'La latitud debe estar entre -90 y 90',
        );
      }
    }

    if (data.longitude !== undefined && data.longitude !== null) {
      if (data.longitude < -180 || data.longitude > 180) {
        throw new BadRequestException(
          'La longitud debe estar entre -180 y 180',
        );
      }
    }

    if (data.propertyTypeId !== undefined) {
      const type = await this.propertyTypeRepository.findOneBy({
        id: data.propertyTypeId,
      });

      if (!type) {
        throw new NotFoundException(
          'Tipo de propiedad no encontrado',
        );
      }
    }
  }

  // Solo se copian los campos editables: nunca id ni ownerId.
  private pickData(dto: UpdatePropertyDto): Partial<Property> {
    const data: Partial<Property> = {
      name: dto.name,
      description: dto.description,
      address: dto.address,
      latitude: dto.latitude,
      longitude: dto.longitude,
      price: dto.price,
      propertyTypeId: dto.propertyTypeId,
      distanceToCampus: dto.distanceToCampus,
      available: dto.available,
      characteristics: dto.characteristics,
      contractConditions: dto.contractConditions,
    };

    return Object.fromEntries(
      Object.entries(data).filter(
        ([, value]) => value !== undefined,
      ),
    );
  }

  private async findEntity(id: number) {
    const property = await this.propertyRepository.findOneBy({ id });

    if (!property) {
      throw new NotFoundException(
        `Propiedad con id ${id} no encontrada`,
      );
    }

    return property;
  }

  async create(
    createPropertyDto: CreatePropertyDto,
    ownerId: number,
  ) {
    for (const field of REQUIRED_FIELDS) {
      if (createPropertyDto[field] === undefined) {
        throw new BadRequestException(
          `Debes enviar ${field}`,
        );
      }
    }

    await this.validateData(createPropertyDto);

    const property = this.propertyRepository.create({
      available: true,
      ...this.pickData(createPropertyDto),
      ownerId,
    });

    const saved = await this.propertyRepository.save(property);

    return this.findOne(saved.id);
  }

  findAll(
    filters: { maxDistance?: number; maxPrice?: number } = {},
  ) {
    const where: FindOptionsWhere<Property> = {};

    if (filters.maxDistance !== undefined) {
      where.distanceToCampus = LessThanOrEqual(
        filters.maxDistance,
      );
    }

    if (filters.maxPrice !== undefined) {
      where.price = LessThanOrEqual(filters.maxPrice);
    }

    return this.propertyRepository.find({
      where,
      relations: {
        amenities: true,
        propertyType: true,
      },
      order: { id: 'ASC' },
    });
  }

  findMine(ownerId: number) {
    return this.propertyRepository.find({
      where: { ownerId },
      relations: {
        amenities: true,
        propertyType: true,
      },
      order: { id: 'ASC' },
    });
  }

  async findOne(id: number) {
    const property = await this.propertyRepository.findOne({
      where: { id },
      relations: {
        amenities: true,
        propertyType: true,
      },
    });

    if (!property) {
      throw new NotFoundException(
        `Propiedad con id ${id} no encontrada`,
      );
    }

    return property;
  }

  async update(
    id: number,
    updatePropertyDto: UpdatePropertyDto,
    currentUser: AuthUser,
  ) {
    const property = await this.findEntity(id);

    checkOwnerOrAdmin(currentUser, property.ownerId);

    await this.validateData(updatePropertyDto);

    Object.assign(
      property,
      this.pickData(updatePropertyDto),
    );

    await this.propertyRepository.save(property);

    return this.findOne(id);
  }

  async remove(id: number, currentUser: AuthUser) {
    const property = await this.findEntity(id);

    checkOwnerOrAdmin(currentUser, property.ownerId);

    await this.propertyRepository.remove(property);

    return { message: 'Propiedad eliminada' };
  }
}
