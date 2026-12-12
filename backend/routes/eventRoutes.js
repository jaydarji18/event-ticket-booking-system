import { Router } from 'express';
import {
  createEvent,
  deleteEvent,
  getUpcomingEvents,
  searchEvents,
  updateEvent,
} from '../controllers/eventController.js';
import { authorizeRoles, protect } from '../middleware/authMiddleware.js';

const router = Router();

// Public routes (/search MUST come before /:id)
router.get('/search', searchEvents);
router.get('/', getUpcomingEvents);

// Admin-only routes
router.post('/', protect, authorizeRoles('admin'), createEvent);
router.put('/:id', protect, authorizeRoles('admin'), updateEvent);
router.delete('/:id', protect, authorizeRoles('admin'), deleteEvent);

export default router;
