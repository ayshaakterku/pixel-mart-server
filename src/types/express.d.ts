import type { UserRole, UserStatus } from "../modules/users/user.types.js";

export type AuthRequestUser = {
  id: string;
  role: UserRole;
  status: UserStatus;
  profile: import("../modules/users/user.types.js").AppUser;
};

declare global {
  namespace Express {
    interface Request {
      user?: AuthRequestUser;
    }
  }
}

export {};
