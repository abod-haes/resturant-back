import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { IsIn, IsString, Matches, ValidateIf } from "class-validator";
import { NOTIFICATION_PREFERENCES } from "../../../common/push/notification-preference";
import type { NotificationPreference } from "../../../database/database.types";

export class RegisterPushDeviceDto {
  @ApiProperty({ description: "Expo project push token; stored encrypted, never returned" })
  @IsString() @Matches(/^(?:Expo|Exponent)PushToken\[[A-Za-z0-9_-]{10,256}\]$/)
  expoPushToken!: string;
  @ApiProperty({ enum: ["ios", "android"] }) @IsIn(["ios", "android"])
  platform!: "ios" | "android";
  @ApiPropertyOptional({ enum: [...NOTIFICATION_PREFERENCES] })
  @ValidateIf((_object, value) => value !== undefined) @IsIn([...NOTIFICATION_PREFERENCES])
  notificationPreference?: NotificationPreference;
}
export class PushDeviceDto {
  @ApiProperty({ format: "uuid" }) id!: string;
  @ApiProperty({ enum: ["ios","android"] }) platform!: "ios" | "android";
  @ApiProperty() isActive!: boolean;
  @ApiProperty({ enum: [...NOTIFICATION_PREFERENCES] }) notificationPreference!: NotificationPreference;
  @ApiProperty({ format: "date-time" }) lastSeenAt!: string;
  @ApiProperty({ format: "date-time" }) createdAt!: string;
}
export class PushDeviceResponseDto {
  @ApiProperty({ type: PushDeviceDto }) data!: PushDeviceDto;
}
export class PushDevicesResponseDto {
  @ApiProperty({ type: [PushDeviceDto] }) data!: PushDeviceDto[];
}
export class PushDeviceUnregisterDto {
  @ApiPropertyOptional() data!: { unregistered: true };
}

export class PatchNotificationPreferenceDto {
  @ApiProperty({ enum: [...NOTIFICATION_PREFERENCES] })
  @IsIn([...NOTIFICATION_PREFERENCES]) notificationPreference!: NotificationPreference;
}
export class DevicePreferenceDto {
  @ApiProperty({ format: "uuid" }) id!: string;
  @ApiProperty({ enum: [...NOTIFICATION_PREFERENCES] }) notificationPreference!: NotificationPreference;
}
export class DevicePreferenceResponseDto {
  @ApiProperty({ type: DevicePreferenceDto }) data!: DevicePreferenceDto;
}
