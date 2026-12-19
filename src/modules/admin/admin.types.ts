import type { ProductFileType } from "../products/product.types.js";
import type { PaymentStatus, OrderStatus } from "../orders/order.types.js";
import type { UserRole, UserStatus } from "../users/user.types.js";

export type AdminDashboardStats = {
  totalUsers: number;
  sellers: number;
  buyers: number;
  admins: number;
  blockedUsers: number;
  totalProducts: number;
  approvedProducts: number;
  pendingProducts: number;
  pendingSellerApplications: number;
  pendingApprovals: number;
  totalOrders: number;
  paidOrders: number;
  verifiedGrossRevenue: number;
};

export type AdminMonthlySalesPoint = {
  month: string;
  label: string;
  orders: number;
  revenue: number;
};

export type AdminMonthlyRegistrationPoint = {
  month: string;
  label: string;
  count: number;
};

export type AdminCategoryPoint = {
  categoryId: string | null;
  name: string;
  slug: string | null;
  count: number;
};

export type AdminDashboard = {
  stats: AdminDashboardStats;
  monthlySales: AdminMonthlySalesPoint[];
  monthlyRegistrations: AdminMonthlyRegistrationPoint[];
  categoryDistribution: AdminCategoryPoint[];
};

export type AdminUser = {
  id: string;
  name: string;
  email: string;
  image: string | null;
  phone: string | null;
  bio: string | null;
  role: UserRole;
  status: UserStatus;
  createdAt: string;
};

export type AdminUserRef = {
  id: string;
  name: string;
  email: string;
  image: string | null;
};

export type AdminOrderItem = {
  productId: string;
  sellerId: string;
  name: string;
  slug: string;
  thumbnail: string;
  fileType: ProductFileType;
  fileSize: number;
  price: number;
  discountPrice: number | null;
  quantity: 1;
  subtotal: number;
  discount: number;
  finalAmount: number;
  lastDownloadedAt: string | null;
};

export type AdminOrder = {
  id: string;
  orderId: string;
  buyer: AdminUserRef | null;
  items: AdminOrderItem[];
  subtotal: number;
  discount: number;
  total: number;
  currency: "usd";
  payment: {
    gateway: "stripe";
    transactionId: string;
    status: PaymentStatus;
    amount: number;
    currency: "usd";
    validatedAt: string | null;
    failureReason: string | null;
  };
  orderStatus: OrderStatus;
  paidAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type AdminPaymentValidationDetails = {
  sessionId: string | null;
  mode: string | null;
  status: string | null;
  paymentStatus: string | null;
  amountTotal: number | null;
  currency: string | null;
  livemode: boolean | null;
};

export type AdminPayment = {
  id: string;
  orderId: string;
  orderStatus: OrderStatus;
  buyer: AdminUserRef | null;
  gateway: "stripe";
  transactionId: string;
  amount: number;
  currency: "usd";
  status: PaymentStatus;
  validatedAt: string | null;
  createdAt: string;
  failureReason: string | null;
  validationDetails: AdminPaymentValidationDetails | null;
};

export type AdminReview = {
  id: string;
  productId: string;
  rating: number;
  comment: string;
  isDeleted: boolean;
  moderationReason: string | null;
  moderatedBy: string | null;
  moderatedAt: string | null;
  createdAt: string;
  updatedAt: string;
  buyer: { id: string; name: string; email: string; image: string | null } | null;
  product: { id: string; name: string; slug: string; thumbnail: string } | null;
};
