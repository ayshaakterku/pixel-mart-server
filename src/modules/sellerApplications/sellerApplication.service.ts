import { ObjectId, type Collection, type Document } from "mongodb";
import { getDb } from "../../config/db.js";
import { ApiError } from "../../lib/apiError.js";
import { escapeRegex } from "../../lib/slugify.js";
import { findUserById, updateUserRole } from "../users/user.service.js";
import type { AppUser } from "../users/user.types.js";
import type {
  AdminSellerApplication,
  PublicSellerApplication,
  SellerApplication,
} from "./sellerApplication.types.js";
import { toPublicSellerApplication } from "./sellerApplication.types.js";
import type {
  CreateSellerApplicationInput,
  ListSellerApplicationsQuery,
} from "./sellerApplication.validation.js";

const APPLICATIONS_COLLECTION = "sellerApplications";

async function applicationsCollection(): Promise<Collection<SellerApplication>> {
  const db = await getDb();
  return db.collection<SellerApplication>(APPLICATIONS_COLLECTION);
}

function isDuplicateKeyError(error: unknown): boolean {
  return (error as { code?: number } | undefined)?.code === 11000;
}

export async function getLatestApplicationForUser(
  userId: string,
): Promise<PublicSellerApplication | null> {
  const collection = await applicationsCollection();
  const application = await collection.findOne({ userId }, { sort: { createdAt: -1 } });
  return application ? toPublicSellerApplication(application) : null;
}

export async function createSellerApplication(
  userId: string,
  input: CreateSellerApplicationInput,
): Promise<PublicSellerApplication> {
  const collection = await applicationsCollection();
  const latest = await collection.findOne({ userId }, { sort: { createdAt: -1 } });

  if (latest?.status === "pending") {
    throw ApiError.conflict("You already have a pending seller application.");
  }
  if (latest?.status === "approved") {
    throw ApiError.conflict("Your seller application has already been approved.");
  }

  const now = new Date();
  const application: SellerApplication = {
    _id: new ObjectId(),
    userId,
    storeName: input.storeName,
    description: input.description,
    phone: input.phone,
    portfolioUrl: input.portfolioUrl ?? null,
    experience: input.experience ?? null,
    status: "pending",
    rejectionReason: null,
    reviewedBy: null,
    reviewedAt: null,
    createdAt: now,
    updatedAt: now,
  };

  try {
    await collection.insertOne(application);
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      throw ApiError.conflict("You already have a pending seller application.");
    }
    throw error;
  }

  return toPublicSellerApplication(application);
}

type ApplicationWithApplicant = SellerApplication & {
  applicantDoc?: Partial<AppUser> | null;
};

function mapAdminApplication(doc: ApplicationWithApplicant): AdminSellerApplication {
  const base = toPublicSellerApplication(doc);
  const applicant = doc.applicantDoc;
  return {
    ...base,
    applicant: applicant
      ? {
          id: applicant._id ?? doc.userId,
          name: applicant.name ?? "Unknown applicant",
          email: applicant.email ?? "",
          image: applicant.image ?? null,
        }
      : null,
  };
}

export async function listApplicationsForAdmin(query: ListSellerApplicationsQuery): Promise<{
  items: AdminSellerApplication[];
  total: number;
}> {
  const collection = await applicationsCollection();
  const pipeline: Document[] = [];

  if (query.status) {
    pipeline.push({ $match: { status: query.status } });
  }

  pipeline.push(
    { $sort: { createdAt: -1 } },
    {
      $lookup: {
        from: "users",
        localField: "userId",
        foreignField: "_id",
        as: "applicantDoc",
      },
    },
    { $unwind: { path: "$applicantDoc", preserveNullAndEmptyArrays: true } },
  );

  if (query.q) {
    const pattern = new RegExp(escapeRegex(query.q), "i");
    pipeline.push({
      $match: {
        $or: [
          { storeName: pattern },
          { description: pattern },
          { "applicantDoc.name": pattern },
          { "applicantDoc.email": pattern },
        ],
      },
    });
  }

  pipeline.push({
    $facet: {
      items: [{ $skip: (query.page - 1) * query.limit }, { $limit: query.limit }],
      total: [{ $count: "count" }],
    },
  });

  const [result] = await collection.aggregate<{
    items: ApplicationWithApplicant[];
    total: Array<{ count: number }>;
  }>(pipeline).toArray();

  return {
    items: (result?.items ?? []).map(mapAdminApplication),
    total: result?.total[0]?.count ?? 0,
  };
}

/** Approve a pending application and promote the applicant from buyer to seller. */
export async function approveSellerApplication(
  id: ObjectId,
  adminId: string,
): Promise<PublicSellerApplication> {
  const collection = await applicationsCollection();
  const existing = await collection.findOne({ _id: id });
  if (!existing) throw ApiError.notFound("Seller application not found");
  if (existing.status !== "pending") {
    throw ApiError.conflict(`This application has already been ${existing.status}.`);
  }

  const applicant = await findUserById(existing.userId);
  if (!applicant) throw ApiError.notFound("Applicant account not found");
  if (applicant.status === "blocked") {
    throw ApiError.conflict(
      "Blocked users cannot be approved as sellers. Unblock the account first.",
    );
  }
  if (applicant.role === "admin") {
    throw ApiError.conflict("Admin accounts do not need a seller application.");
  }

  const now = new Date();
  const approved = await collection.findOneAndUpdate(
    { _id: id, status: "pending" },
    {
      $set: {
        status: "approved",
        rejectionReason: null,
        reviewedBy: adminId,
        reviewedAt: now,
        updatedAt: now,
      },
    },
    { returnDocument: "after" },
  );

  if (!approved) {
    throw ApiError.conflict("This application has already been reviewed.");
  }

  try {
    const updatedUser = await updateUserRole(existing.userId, "seller");
    if (!updatedUser) throw new Error("Applicant account disappeared during approval");
  } catch (error) {
    // Roll the application back so the admin can retry safely.
    await collection.updateOne(
      { _id: id },
      { $set: { status: "pending", reviewedBy: null, reviewedAt: null, updatedAt: new Date() } },
    );
    throw error;
  }

  return toPublicSellerApplication(approved);
}

export async function rejectSellerApplication(
  id: ObjectId,
  adminId: string,
  reason: string,
): Promise<PublicSellerApplication> {
  const collection = await applicationsCollection();
  const now = new Date();

  const rejected = await collection.findOneAndUpdate(
    { _id: id, status: "pending" },
    {
      $set: {
        status: "rejected",
        rejectionReason: reason,
        reviewedBy: adminId,
        reviewedAt: now,
        updatedAt: now,
      },
    },
    { returnDocument: "after" },
  );

  if (!rejected) {
    const existing = await collection.findOne({ _id: id });
    if (!existing) throw ApiError.notFound("Seller application not found");
    throw ApiError.conflict(`This application has already been ${existing.status}.`);
  }

  return toPublicSellerApplication(rejected);
}
