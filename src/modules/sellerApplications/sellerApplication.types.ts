import type { ObjectId } from "mongodb";

export const SELLER_APPLICATION_STATUSES = ["pending", "approved", "rejected"] as const;
export type SellerApplicationStatus = (typeof SELLER_APPLICATION_STATUSES)[number];

export type SellerApplication = {
  _id: ObjectId;
  userId: string;
  storeName: string;
  description: string;
  phone: string;
  portfolioUrl: string | null;
  experience: string | null;
  status: SellerApplicationStatus;
  rejectionReason: string | null;
  reviewedBy: string | null;
  reviewedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

export type PublicSellerApplication = {
  id: string;
  userId: string;
  storeName: string;
  description: string;
  phone: string;
  portfolioUrl: string | null;
  experience: string | null;
  status: SellerApplicationStatus;
  rejectionReason: string | null;
  reviewedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type ApplicantSummary = {
  id: string;
  name: string;
  email: string;
  image: string | null;
};

export type AdminSellerApplication = PublicSellerApplication & {
  applicant: ApplicantSummary | null;
};

export function toPublicSellerApplication(application: SellerApplication): PublicSellerApplication {
  return {
    id: application._id.toHexString(),
    userId: application.userId,
    storeName: application.storeName,
    description: application.description,
    phone: application.phone,
    portfolioUrl: application.portfolioUrl ?? null,
    experience: application.experience ?? null,
    status: application.status,
    rejectionReason: application.rejectionReason ?? null,
    reviewedAt: application.reviewedAt ? application.reviewedAt.toISOString() : null,
    createdAt: application.createdAt.toISOString(),
    updatedAt: application.updatedAt.toISOString(),
  };
}
