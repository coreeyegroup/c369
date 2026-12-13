/**
 * Parses a request body with a zod schema from @c369/contracts; a failure answers 400 with a readable message.
 * Must never: echo password fields back in the error.
 */
import { BadRequestException } from '@nestjs/common';
import type { z } from 'zod';

export function parseBody<S extends z.ZodType>(schema: S, body: unknown): z.infer<S> {
  const result = schema.safeParse(body ?? {});
  if (!result.success) {
    const issue = result.error.issues[0];
    const field = issue?.path.join('.') || 'body';
    throw new BadRequestException(`${field}: ${issue?.message ?? 'invalid'}`);
  }
  return result.data;
}
