import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';

import { PropertyAmenitiesService } from './property-amenities.service.js';
import { SetPropertyAmenitiesDto } from './dto/set-property-amenities.dto.js';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import { RolesGuard } from '../auth/roles.guard.js';
import { Roles } from '../auth/roles.decorator.js';
import { RoleName } from '../common/enums/role-name.enum.js';
import type { AuthenticatedRequest } from '../auth/auth-request.interface.js';

@Controller('properties/:propertyId/amenities')
export class PropertyAmenitiesController {
  constructor(
    private readonly propertyAmenitiesService: PropertyAmenitiesService,
  ) {}

  @Get()
  findAll(
    @Param('propertyId', ParseIntPipe) propertyId: number,
  ) {
    return this.propertyAmenitiesService.findAll(propertyId);
  }

  @Put()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(RoleName.LANDLORD, RoleName.ADMIN)
  setAll(
    @Param('propertyId', ParseIntPipe) propertyId: number,
    @Body() setPropertyAmenitiesDto: SetPropertyAmenitiesDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.propertyAmenitiesService.setAll(
      propertyId,
      setPropertyAmenitiesDto.amenityIds,
      req.user,
    );
  }

  @Post(':amenityId')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(RoleName.LANDLORD, RoleName.ADMIN)
  add(
    @Param('propertyId', ParseIntPipe) propertyId: number,
    @Param('amenityId', ParseIntPipe) amenityId: number,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.propertyAmenitiesService.add(
      propertyId,
      amenityId,
      req.user,
    );
  }

  @Delete(':amenityId')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(RoleName.LANDLORD, RoleName.ADMIN)
  remove(
    @Param('propertyId', ParseIntPipe) propertyId: number,
    @Param('amenityId', ParseIntPipe) amenityId: number,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.propertyAmenitiesService.remove(
      propertyId,
      amenityId,
      req.user,
    );
  }
}
