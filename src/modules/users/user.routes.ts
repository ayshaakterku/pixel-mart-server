import { Router } from "express";
import { sendSuccess } from "../../lib/apiResponse.js";
import { verifyToken } from "../../middlewares/verifyToken.js";
import { validate } from "../../middlewares/validate.js";
import { toPublicUser } from "./user.types.js";
import { updateUserProfile } from "./user.service.js";
import { updateMeSchema } from "./user.validation.js";

export const usersRouter = Router();

/** Current user's application profile (role/status are read-only). */
usersRouter.get("/me", verifyToken, (req, res) => {
  const user = req.user!;
  sendSuccess(res, { user: toPublicUser(user.profile) });
});

usersRouter.patch(
  "/me",
  verifyToken,
  validate({ body: updateMeSchema }),
  async (req, res) => {
    const user = req.user!;
    const input = req.body as {
      name?: string;
      image?: string;
      phone?: string;
      bio?: string;
    };

    const updated = await updateUserProfile(user.id, {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.image !== undefined ? { image: input.image === "" ? null : input.image } : {}),
      ...(input.phone !== undefined ? { phone: input.phone === "" ? null : input.phone } : {}),
      ...(input.bio !== undefined ? { bio: input.bio === "" ? null : input.bio } : {}),
    });

    sendSuccess(res, { user: updated ? toPublicUser(updated) : toPublicUser(user.profile) }, {
      message: "Profile updated",
    });
  },
);
