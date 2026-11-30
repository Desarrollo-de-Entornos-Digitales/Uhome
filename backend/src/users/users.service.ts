
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import bcrypt from 'bcryptjs';

import { User } from './user.entity.js';
import { Role } from '../roles/role.entity.js';
import { CreateUserDto } from './dto/create-user.dto.js';
import { UpdateUserDto } from './dto/update-user.dto.js';
import { RoleName } from '../common/enums/role-name.enum.js';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD_LENGTH = 6;

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User)
    private readonly usersRepository: Repository<User>,

    @InjectRepository(Role)
    private readonly rolesRepository: Repository<Role>,
  ) {}

  private hidePrivateData(user: User) {
    const {
      password: _password,
      passwordResetTokenHash: _resetTokenHash,
      passwordResetExpiresAt: _resetExpiresAt,
      ...result
    } = user;

    return result;
  }

  private async findEntity(id: number) {
    const user = await this.usersRepository.findOneBy({ id });

    if (!user) {
      throw new NotFoundException(
        `Usuario con id ${id} no encontrado`,
      );
    }

    return user;
  }

  private cleanText(value: unknown, field: string) {
    if (typeof value !== 'string' || !value.trim()) {
      throw new BadRequestException(
        `${field} no puede estar vacío`,
      );
    }

    return value.trim();
  }

  private cleanEmail(value: unknown) {
    const email = this.cleanText(value, 'email').toLowerCase();

    if (!EMAIL_PATTERN.test(email)) {
      throw new BadRequestException('El correo no es válido');
    }

    return email;
  }

  private checkPassword(value: unknown) {
    if (
      typeof value !== 'string' ||
      value.length < MIN_PASSWORD_LENGTH
    ) {
      throw new BadRequestException(
        'La contraseña debe tener al menos 6 caracteres',
      );
    }

    return value;
  }

  private checkNotSelf(id: number, currentUserId: number) {
    if (id === currentUserId) {
      throw new BadRequestException(
        'No puedes hacer esta acción sobre tu propia cuenta',
      );
    }
  }

  async create(createUserDto: CreateUserDto) {
    if (
      !createUserDto.email ||
      !createUserDto.password ||
      !createUserDto.fullName ||
      !createUserDto.username
    ) {
      throw new BadRequestException(
        'Debes enviar email, password, fullName y username',
      );
    }

    const email = this.cleanEmail(createUserDto.email);
    const password = this.checkPassword(createUserDto.password);
    const fullName = this.cleanText(
      createUserDto.fullName,
      'fullName',
    );
    const username = this.cleanText(
      createUserDto.username,
      'username',
    );

    const exists = await this.usersRepository.findOneBy({ email });

    if (exists) {
      throw new ConflictException('El correo ya está registrado');
    }

    const studentRole = await this.rolesRepository.findOneBy({
      name: RoleName.STUDENT,
    });

    const user = this.usersRepository.create({
      email,
      password: await bcrypt.hash(password, 10),
      fullName,
      username,
      roleId: studentRole?.id,
    });

    const saved = await this.usersRepository.save(user);

    return this.findOne(saved.id);
  }

  async findAll() {
    const users = await this.usersRepository.find({
      relations: {
        role: true,
      },
      order: {
        id: 'ASC',
      },
    });

    return users.map((user) => this.hidePrivateData(user));
  }

  async findOne(id: number) {
    const user = await this.usersRepository.findOne({
      where: { id },
      relations: {
        role: true,
      },
    });

    if (!user) {
      throw new NotFoundException(
        `Usuario con id ${id} no encontrado`,
      );
    }

    return this.hidePrivateData(user);
  }

  findByEmail(email: string) {
    return this.usersRepository.findOne({
      where: { email },
      relations: {
        role: true,
      },
    });
  }

  findForAuth(id: number) {
    return this.usersRepository.findOne({
      where: { id },
      relations: {
        role: true,
      },
    });
  }

  async setPasswordResetToken(
    id: number,
    tokenHash: string,
    expiresAt: Date,
  ) {
    const user = await this.findEntity(id);

    user.passwordResetTokenHash = tokenHash;
    user.passwordResetExpiresAt = expiresAt;

    await this.usersRepository.save(user);

    return user;
  }

  findByPasswordResetTokenHash(tokenHash: string) {
    return this.usersRepository.findOne({
      where: {
        passwordResetTokenHash: tokenHash,
      },
    });
  }

  async resetPassword(id: number, password: string) {
    const user = await this.findEntity(id);

    user.password = await bcrypt.hash(password, 10);
    user.passwordResetTokenHash = null;
    user.passwordResetExpiresAt = null;

    await this.usersRepository.save(user);

    return {
      message: 'Contraseña actualizada correctamente',
    };
  }

  async update(
    id: number,
    updateUserDto: UpdateUserDto,
  ) {
    const user = await this.findEntity(id);

    if (updateUserDto.email !== undefined) {
      const email = this.cleanEmail(updateUserDto.email);

      if (email !== user.email) {
        const exists = await this.usersRepository.findOneBy({
          email,
        });

        if (exists) {
          throw new ConflictException(
            'El correo ya está registrado',
          );
        }
      }

      user.email = email;
    }

    if (updateUserDto.fullName !== undefined) {
      user.fullName = this.cleanText(
        updateUserDto.fullName,
        'fullName',
      );
    }

    if (updateUserDto.username !== undefined) {
      user.username = this.cleanText(
        updateUserDto.username,
        'username',
      );
    }

    if (updateUserDto.password !== undefined) {
      user.password = await bcrypt.hash(
        this.checkPassword(updateUserDto.password),
        10,
      );
    }

    await this.usersRepository.save(user);

    return this.findOne(id);
  }

  async setRole(
    id: number,
    roleId: number,
    currentUserId: number,
  ) {
    this.checkNotSelf(id, currentUserId);

    const newRoleId = Number(roleId);

    if (!Number.isInteger(newRoleId) || newRoleId < 1) {
      throw new BadRequestException(
        'Debes enviar un roleId válido',
      );
    }

    const user = await this.findEntity(id);

    const role = await this.rolesRepository.findOneBy({
      id: newRoleId,
    });

    if (!role) {
      throw new NotFoundException('Rol no encontrado');
    }

    user.roleId = role.id;

    await this.usersRepository.save(user);

    return this.findOne(id);
  }

  async setActive(
    id: number,
    isActive: boolean,
    currentUserId: number,
  ) {
    this.checkNotSelf(id, currentUserId);

    const user = await this.findEntity(id);

    user.isActive = isActive;

    await this.usersRepository.save(user);

    return {
      id: user.id,
      email: user.email,
      isActive: user.isActive,
    };
  }

  async remove(id: number) {
    const user = await this.findEntity(id);

    await this.usersRepository.remove(user);

    return {
      message: 'Usuario eliminado',
    };
  }
}
