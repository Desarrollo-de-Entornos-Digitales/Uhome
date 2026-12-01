import {
  Column,
  Entity,
  JoinColumn,
  JoinTable,
  ManyToMany,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';

import { Amenity } from '../amenities/amenity.entity.js';
import { PropertyType } from '../property-types/property-type.entity.js';
import { User } from '../users/user.entity.js';

@Entity()
export class Property {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  name: string;

  @Column()
  description: string;

  @Column()
  address: string;

  @Column({ type: 'double precision', nullable: true })
  latitude: number | null;

  @Column({ type: 'double precision', nullable: true })
  longitude: number | null;

  @Column()
  price: number;

  @Column({ nullable: true })
  propertyTypeId: number;

  @ManyToOne(() => PropertyType, { nullable: true })
  @JoinColumn({ name: 'propertyTypeId' })
  propertyType: PropertyType;

  @Column()
  distanceToCampus: number;

  @Column()
  available: boolean;

  @Column({ type: 'simple-array', nullable: true })
  characteristics: string[] | null;

  @Column({ type: 'text', nullable: true })
  contractConditions: string | null;

  @Column({ type: 'int', nullable: true })
  ownerId: number | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'ownerId' })
  owner: User | null;

  @ManyToMany(() => Amenity)
  @JoinTable()
  amenities: Amenity[];
}
