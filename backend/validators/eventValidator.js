import { z } from 'zod';

const numericPreprocessor = (message) =>
  z.preprocess((val) => {
    if (val === undefined || val === null || val === '') return undefined;
    if (typeof val === 'boolean') return Number.NaN;
    return Number(val);
  }, z.number({ message }).finite(message).optional());

const requiredNumber = (message) =>
  z.preprocess((val) => {
    if (val === undefined || val === null || val === '' || typeof val === 'boolean') {
      return Number.NaN;
    }
    return Number(val);
  }, z.number({ message }).finite(message));

const optionalBannerUrl = z.preprocess((val) => {
  if (val === undefined || val === null) return null;
  if (typeof val === 'string' && val.trim() === '') return null;
  return typeof val === 'string' ? val.trim() : val;
}, z.string().url('banner_url must be a valid URL').nullable().optional());

const isValidDateString = (val) => !Number.isNaN(Date.parse(val));

export const EVENT_CATEGORIES = ['concert', 'conference', 'sports', 'theatre'];

const categoryPreprocessor = z.preprocess((val) => {
  if (val === undefined || val === null) return undefined;
  if (typeof val === 'string') {
    const trimmed = val.trim().toLowerCase();
    return trimmed === '' ? undefined : trimmed;
  }
  return val;
}, z.enum(EVENT_CATEGORIES, { message: `category must be one of: ${EVENT_CATEGORIES.join(', ')}` }));

export const eventIdParamSchema = z.object({
  id: z
    .string()
    .regex(/^\d+$/, 'Event ID must be a positive integer')
    .transform(Number)
    .refine((n) => n > 0, 'Event ID must be a positive integer'),
});

export const createEventSchema = z.object({
  title: z
    .string({ message: 'Title is required' })
    .trim()
    .min(1, 'Title is required')
    .max(200, 'Title must be at most 200 characters'),
  description: z
    .string()
    .trim()
    .optional()
    .nullable()
    .transform((val) => (val ? val : null)),
  category: categoryPreprocessor.optional().transform((val) => val ?? 'concert'),
  venue: z
    .string({ message: 'Venue is required' })
    .trim()
    .min(1, 'Venue is required')
    .max(200, 'Venue must be at most 200 characters'),
  city: z
    .string({ message: 'City is required' })
    .trim()
    .min(1, 'City is required')
    .max(100, 'City must be at most 100 characters'),
  event_date: z
    .string({ message: 'Event date is required' })
    .refine(isValidDateString, 'Invalid event_date format')
    .refine(
      (val) => new Date(val).getTime() > Date.now(),
      'event_date must be in the future'
    ),
  banner_url: optionalBannerUrl,
  base_price: requiredNumber('base_price must be a valid number').refine(
    (val) => val >= 0,
    'base_price must be 0 or greater'
  ),
  total_seats: requiredNumber('total_seats must be a valid integer')
    .refine((val) => Number.isInteger(val), 'total_seats must be an integer')
    .refine((val) => val > 0, 'total_seats must be a positive integer'),
});

export const updateEventSchema = z
  .object({
    title: z.string().trim().min(1, 'Title cannot be empty').max(200).optional(),
    description: z.string().trim().nullable().optional(),
    category: categoryPreprocessor.optional(),
    venue: z.string().trim().min(1, 'Venue cannot be empty').max(200).optional(),
    city: z.string().trim().min(1, 'City cannot be empty').max(100).optional(),
    event_date: z
      .string()
      .refine(isValidDateString, 'Invalid event_date format')
      .optional(),
    banner_url: optionalBannerUrl,
    base_price: numericPreprocessor('base_price must be a valid number').refine(
      (val) => val === undefined || val >= 0,
      'base_price must be 0 or greater'
    ),
    total_seats: numericPreprocessor('total_seats must be a valid integer')
      .refine((val) => val === undefined || Number.isInteger(val), 'total_seats must be an integer')
      .refine((val) => val === undefined || val > 0, 'total_seats must be a positive integer'),
    status: z.enum(['upcoming', 'ongoing', 'completed', 'cancelled']).optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for update',
  });

export const listEventsQuerySchema = z.object({
  page: numericPreprocessor('page must be a positive integer')
    .refine((val) => val === undefined || (Number.isInteger(val) && val > 0), 'page must be a positive integer')
    .transform((val) => val ?? 1),
  limit: numericPreprocessor('limit must be a positive integer')
    .refine((val) => val === undefined || (Number.isInteger(val) && val > 0 && val <= 100), 'limit must be between 1 and 100')
    .transform((val) => val ?? 10),
});

export const searchEventsQuerySchema = z
  .object({
    q: z.string().trim().optional(),
    name: z.string().trim().optional(),
    venue: z.string().trim().optional(),
    category: z.string().trim().optional(),
    startDate: z
      .string()
      .optional()
      .refine((val) => !val || isValidDateString(val), 'Invalid startDate'),
    endDate: z
      .string()
      .optional()
      .refine((val) => !val || isValidDateString(val), 'Invalid endDate'),
    minPrice: numericPreprocessor('minPrice must be a valid number').refine(
      (val) => val === undefined || val >= 0,
      'minPrice must be 0 or greater'
    ),
    maxPrice: numericPreprocessor('maxPrice must be a valid number').refine(
      (val) => val === undefined || val >= 0,
      'maxPrice must be 0 or greater'
    ),
  })
  .refine(
    (data) =>
      data.minPrice === undefined ||
      data.maxPrice === undefined ||
      data.minPrice <= data.maxPrice,
    {
      message: 'minPrice cannot be greater than maxPrice',
      path: ['minPrice'],
    }
  )
  .refine(
    (data) =>
      !data.startDate ||
      !data.endDate ||
      new Date(data.startDate).getTime() <= new Date(data.endDate).getTime(),
    {
      message: 'startDate cannot be after endDate',
      path: ['startDate'],
    }
  );
