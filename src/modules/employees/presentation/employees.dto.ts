import { Type } from "class-transformer";
import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength, ValidateIf } from "class-validator";
import type { Department, EmployeeAssignmentScope } from "../../../database/database.types";

export class EmployeeAssignmentInputDto {
  @ApiPropertyOptional({ enum: ["branch", "floor", "area"] })
  @ValidateIf((_object, value) => value !== undefined) @IsIn(["branch", "floor", "area"])
  assignmentScope?: EmployeeAssignmentScope;
  @ApiPropertyOptional({ type: String, format: "uuid", nullable: true })
  @IsOptional() @IsUUID("4") floorId?: string | null;
  @ApiPropertyOptional({ type: String, format: "uuid", nullable: true })
  @IsOptional() @IsUUID("4") areaId?: string | null;
}

export class CreateEmployeeDto extends EmployeeAssignmentInputDto {
  @ApiProperty({ format: "uuid" }) @IsUUID("4") branchId!: string;
  @ApiProperty({ enum: ["waiter", "hookah"] }) @IsIn(["waiter", "hookah"]) department!: Department;
  @ApiProperty() @Matches(/^[A-Za-z0-9._-]{3,64}$/) username!: string;
  @ApiProperty() @IsString() @Matches(/\S/u) @MaxLength(200) name!: string;
  @ApiProperty({ writeOnly: true, minLength: 12 }) @IsString() @MinLength(12) @MaxLength(128) initialPassword!: string;
}
export class PatchEmployeeDto extends EmployeeAssignmentInputDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @Matches(/\S/u) @MaxLength(200) name?: string;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isActive?: boolean;
  @ApiPropertyOptional({ enum: ["waiter", "hookah"] }) @IsOptional() @IsIn(["waiter", "hookah"]) department?: Department;
}
export class ResetEmployeePasswordDto {
  @ApiProperty({ writeOnly: true }) @IsString() @MinLength(12) @MaxLength(128) initialPassword!: string;
}
export class ListEmployeesQueryDto {
  @ApiPropertyOptional() @IsOptional() @IsUUID("4") branchId?: string;
  @ApiPropertyOptional({ default: 20 }) @IsOptional() @Type(() => Number)
  @IsInt() @Min(1) @Max(100) limit = 20;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(500) cursor?: string;
}
export class EmployeeDto {
  @ApiProperty() id!: string;
  @ApiProperty() username!: string;
  @ApiProperty() name!: string;
  @ApiProperty() branchId!: string;
  @ApiProperty({ enum: ["waiter", "hookah"] }) department!: Department;
  @ApiProperty({ enum: ["branch", "floor", "area"] }) assignmentScope!: EmployeeAssignmentScope;
  @ApiProperty({ type: String, format: "uuid", nullable: true }) floorId!: string | null;
  @ApiProperty({ type: String, nullable: true }) floorName!: string | null;
  @ApiProperty({ type: String, format: "uuid", nullable: true }) areaId!: string | null;
  @ApiProperty({ type: String, nullable: true }) areaName!: string | null;
  @ApiProperty() isActive!: boolean;
  @ApiProperty() mustChangePassword!: boolean;
  @ApiProperty() createdAt!: string;
}
export class EmployeeResponseDto { @ApiProperty({ type: EmployeeDto }) data!: EmployeeDto; }
export class EmployeeListPageMetaDto {
  @ApiProperty({ type: String, nullable: true }) nextCursor!: string | null;
  @ApiProperty() hasMore!: boolean;
  @ApiPropertyOptional({ type: Number, minimum: 1, description: "Total pages for the filtered result at the requested limit." }) totalPages?: number;
}
export class EmployeeListResponseDto {
  @ApiProperty({ type: [EmployeeDto] }) data!: EmployeeDto[];
  @ApiProperty({ type: EmployeeListPageMetaDto }) meta!: EmployeeListPageMetaDto;
}
export class ShiftDto {
  @ApiProperty() id!: string;
  @ApiProperty() userId!: string;
  @ApiProperty() branchId!: string;
  @ApiProperty({ enum: ["waiter", "hookah"] }) department!: Department;
  @ApiProperty() startedAt!: string;
  @ApiProperty() autoEndAt!: string;
  @ApiProperty({ nullable: true }) endedAt!: string | null;
}
export class ShiftResponseDto { @ApiProperty({ type: ShiftDto, nullable: true }) data!: ShiftDto | null; }
export class ShiftEndResponseDto { @ApiProperty({ type: ShiftDto }) data!: ShiftDto; }
