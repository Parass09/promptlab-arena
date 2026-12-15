import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { loginSchema, signupSchema, type LoginInput, type SignupInput } from '@promptlab/shared';
import { UserModel } from '../models/User.js';
import { ProjectModel } from '../models/Project.js';
import {
  clearAuthCookie,
  requireAuth,
  setAuthCookie,
  signAuthToken,
  type AuthenticatedRequest,
} from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { AppError } from '../middleware/errorHandler.js';

export const authRouter = Router();

authRouter.post('/signup', validateBody(signupSchema), async (req, res, next) => {
  try {
    const { name, email, password } = req.body as SignupInput;
    const existing = await UserModel.findOne({ email });
    if (existing) {
      throw new AppError(409, 'EMAIL_EXISTS', 'An account with this email already exists');
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const user = await UserModel.create({ name, email, passwordHash, role: 'member' });

    // Create a clean default workspace for new users
    await ProjectModel.create({
      ownerId: user._id,
      slug: 'default-arena',
      name: 'default-arena',
      description: 'Your starter LLM evaluation & prompt regression workspace.',
      environment: 'sandbox',
      defaultGateThreshold: 0.8,
      maxRegressionPct: 10,
    });

    const token = signAuthToken(user);
    setAuthCookie(res, token);
    res.status(201).json({ user: user.toDTO() });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/login', validateBody(loginSchema), async (req, res, next) => {
  try {
    const { email, password } = req.body as LoginInput;
    const user = await UserModel.findOne({ email });
    if (!user) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
    }

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
    }

    const token = signAuthToken(user);
    setAuthCookie(res, token);
    res.json({ user: user.toDTO() });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/logout', (_req, res) => {
  clearAuthCookie(res);
  res.json({ ok: true });
});

authRouter.get('/me', requireAuth, (req: AuthenticatedRequest, res) => {
  res.json({ user: req.user!.toDTO() });
});
