export class CreatePropertyDto {
  name: string;

  description: string;

  address: string;

  latitude?: number | null;

  longitude?: number | null;

  price: number;

  propertyTypeId: number;

  distanceToCampus: number;

  available?: boolean;

  characteristics?: string[] | null;

  contractConditions?: string | null;
}
