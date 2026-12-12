import { z } from 'zod';

const boundedIntSchema = (label, min, max) =>
  z.preprocess(
    (val) => {
      if (val === undefined || val === null || val === '' || typeof val === 'boolean') {
        return Number.NaN;
      }
      return Number(val);
    },
    z
      .number({ message: `${label} must be a whole number` })
      .finite(`${label} must be a whole number`)
      .int(`${label} must be a whole number`)
      .min(min, `At least ${min} ${label} required`)
      .max(max, `Cannot exceed ${max} ${label}`)
  );

export const idParamSchema = z.object({
  id: z
    .string()
    .regex(/^\d+$/, 'ID must be a positive integer')
    .transform(Number)
    .refine((n) => n > 0, 'ID must be a positive integer'),
});

export const bookTicketsSchema = z.object({
  tickets: boundedIntSchema('tickets', 1, 10),
});

export const addSeatsSchema = z.object({
  seats: boundedIntSchema('seats', 1, 5000),
});
