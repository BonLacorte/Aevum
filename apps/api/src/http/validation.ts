import { PipeTransform } from '@nestjs/common';
import { plainToInstance, type ClassConstructor } from 'class-transformer';
import { validateSync, type ValidationError } from 'class-validator';
import { Problem } from './problem';

export class DtoPipe<T extends object> implements PipeTransform<unknown, T> {
  constructor(private readonly dto: ClassConstructor<T>) {}
  transform(value: unknown): T {
    if (value === null || typeof value !== 'object' || Array.isArray(value))
      throw new Problem(422, 'VALIDATION_FAILED', 'An object is required.');
    if (
      Object.keys(value).some((key) =>
        ['__proto__', 'constructor', 'prototype'].includes(key),
      )
    )
      throw new Problem(
        422,
        'VALIDATION_FAILED',
        'Unknown fields are not allowed.',
      );
    const instance = plainToInstance(this.dto, value, {
      enableImplicitConversion: false,
    });
    const violations = validateSync(instance, {
      whitelist: true,
      forbidNonWhitelisted: true,
      forbidUnknownValues: true,
      validationError: { target: false, value: false },
    });
    if (violations.length) {
      const fields: Record<string, string[]> = {};
      const add = (items: ValidationError[], prefix = '') => {
        for (const item of items) {
          const name = prefix + item.property;
          fields[name] = Object.values(
            item.constraints ?? { invalid: 'Invalid value.' },
          );
          if (item.children?.length) add(item.children, name + '.');
        }
      };
      add(violations);
      throw new Problem(
        422,
        'VALIDATION_FAILED',
        'One or more fields are invalid.',
        fields,
      );
    }
    return instance;
  }
}
export function requireVersion(value: unknown): number {
  if (
    typeof value !== 'string' ||
    !/^[1-9]\d*$/.test(value) ||
    !Number.isSafeInteger(Number(value)) ||
    Number(value) > 2147483647
  ) {
    throw new Problem(
      422,
      'VERSION_REQUIRED',
      'X-Resource-Version must be a positive integer.',
    );
  }
  return Number(value);
}
export function assertVersion(actual: number, value: unknown): void {
  if (actual !== requireVersion(value))
    throw new Problem(
      409,
      'STALE_VERSION',
      'The resource changed. Reload it before retrying.',
    );
}
export class UuidPipe implements PipeTransform<string, string> {
  transform(value: string): string {
    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        value,
      )
    )
      throw new Problem(422, 'INVALID_ID', 'A UUID is required.');
    return value.toLowerCase();
  }
}
