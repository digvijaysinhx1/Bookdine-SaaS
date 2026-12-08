import * as authService from "../services/auth.service.js";

export const register = async (req, res, next) => {
  try {
    const result = await authService.register(req.body);
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
};

export const login = async (req, res, next) => {
  try {
    const result = await authService.login(req.body);
    res.status(200).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
};

export const refresh = async (req, res, next) => {
  try {
    const result = await authService.refresh(req.body);
    res.status(200).json({ success: true, data: result });
  } catch (err) { next(err); }
};

export const logout = async (req, res, next) => {
  try {
    const result = await authService.logout(req.body);
    res.status(200).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
};

export const passwordResetDestination = async (req, res, next) => {
  try {
    const result = await authService.getPasswordResetDestination(req.body.access_token);
    res.status(200).json({ success: true, data: result });
  } catch (err) { next(err); }
};
