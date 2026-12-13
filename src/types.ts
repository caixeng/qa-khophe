// =============================================
// QA KHOPHE — TypeScript Types
// Khớp với Supabase schema + Pages
// =============================================

// --- Type aliases ---

export type UserRole = 'admin' | 'manager' | 'staff' | 'warehouse_manager' | 'accountant';
export type ContactType = 'supplier' | 'customer' | 'partner';
export type SourceCategory = 'factory' | 'warehouse' | 'construction' | 'individual' | 'other';
export type PaymentStatus = 'unpaid' | 'partial' | 'paid';
export type ProcessingStatus = 'pending' | 'grinding' | 'done';
export type ExpenseCategory =
  'fuel' | 'blade' | 'oil' | 'labor' | 'parts' | 'transport' | 'maintenance' | 'other';
export type AdvanceType = 'advance' | 'settlement' | 'ung' | 'hoan';
export type EmployeeRole = 'grinder' | 'weigher' | 'driver' | 'manager' | 'staff';

// --- Data Models ---

export interface User {
  id: string;
  auth_id?: string;
  email: string;
  full_name: string;
  role: UserRole;
  phone?: string;
  is_active: boolean;
  created_at: string;
}

export interface Contact {
  id: string;
  name: string;
  type: ContactType;
  phone?: string;
  address?: string;
  notes?: string;
  status?: string;
  is_active?: boolean;
  /** Giá mặc định đ/kg: giá nhập với NCC, giá xuất với khách hàng. */
  default_price_per_kg?: number;
  /** Người liên hệ trực tiếp tại đơn vị (chủ vựa, thủ kho, quản đốc...) */
  contact_person?: string;
  /** Phân loại nguồn phế: nhà máy, vựa phế, công trình, nhỏ lẻ, khác */
  source_category?: SourceCategory;
  /** Khu vực / Tuyến thu mua để Anh Hồ ghép chuyến */
  region?: string;
  /** Loại phế chủ lực của đơn vị */
  main_material_type?: string;
  /** Thông tin tài khoản ngân hàng thanh toán */
  bank_info?: string;
  /** Người phụ trách thu mua đơn vị này (mặc định: Anh Hồ) */
  collector_name?: string;
  created_at?: string;
  updated_at?: string;
}

export type ImportType = 'nvl' | 'thanh_pham';
export type ExportType = 'nvl' | 'thanh_pham';

export interface Import {
  id: string;
  date: string;
  contact_id?: string;
  contact_name?: string;
  /** Khối lượng ghi nhận công nợ / thanh toán với NCC */
  quantity_kg: number;
  /** Khối lượng thực tế nhận được tại kho (mặc định bằng quantity_kg nếu không lệch) */
  actual_quantity_kg?: number;
  material_type: string;
  import_type?: ImportType;
  price_per_kg: number;
  total_amount: number;
  payment_status: PaymentStatus;
  processing_status: ProcessingStatus;
  /** Người trực tiếp đi thu mua lô phế (mặc định: Anh Hồ) */
  collector_name?: string;
  /** Biển số xe / chuyến xe vận chuyển */
  vehicle_info?: string;
  /** Mã phiếu cân tại đơn vị cung cấp (nếu có) */
  supplier_slip_code?: string;
  notes?: string;
  created_by?: string;
  created_at?: string;
}

export interface Grinding {
  loss_category?: import('./lib/loss').LossCategory;
  loss_notes?: string;
  id: string;
  date: string;
  import_id?: string;
  contact_id?: string;
  contact_name?: string;
  input_qty_kg?: number;
  output_qty_kg?: number;
  loss_kg?: number;
  loss_pct?: number;
  bags_count?: number;
  worker?: string;
  notes?: string;
  created_by?: string;
  created_at?: string;
}

export interface Export {
  id: string;
  date: string;
  contact_id?: string;
  contact_name?: string;
  bags_count: number;
  total_kg?: number;
  export_type?: ExportType;
  price_per_kg: number;
  total_amount: number;
  payment_status: PaymentStatus;
  weighing_session_id?: string;
  notes?: string;
  created_by?: string;
  created_at?: string;
}

export interface WeighingSession {
  id: string;
  tare_kg?: number;
  date: string;
  material_type: string;
  total_bags: number;
  total_kg?: number;
  contact_id?: string;
  contact_name?: string;
  notes?: string;
  created_by?: string;
  created_at?: string;
}

export interface WeighingBag {
  id: string;
  session_id: string;
  bag_number: number;
  weight_kg: number;
  notes?: string;
}

export interface Expense {
  id: string;
  date: string;
  category: ExpenseCategory;
  amount: number;
  description?: string;
  notes?: string;
  created_by?: string;
  created_at?: string;
}

export type AdvancePurpose = 'unclassified' | 'workshop' | 'materials' | 'payroll' | 'other';

export interface Advance {
  id: string;
  date: string;
  amount: number;
  person?: string;
  type: AdvanceType;
  purpose?: AdvancePurpose;
  employee_id?: string;
  original_advance_id?: string;
  accounted_amount?: number;
  returned_amount?: number;
  outstanding_amount?: number;
  notes?: string;
  created_by?: string;
  created_at?: string;
}

export interface Employee {
  id: string;
  name: string;
  role: EmployeeRole;
  daily_salary: number;
  phone?: string;
  address?: string;
  join_date?: string;
  status: 'active' | 'inactive';
  notes?: string;
  created_at?: string;
}

export interface Attendance {
  overtime_multiplier?: number;
  id: string;
  date: string;
  employee_id?: string;
  employee_name: string;
  work_shift: number; // 1 = 1 công, 0.5 = 1/2 công, 1.5 = 1.5 công
  overtime_hours?: number;
  daily_pay: number;
  advance_pay?: number;
  net_pay: number;
  payment_status: PaymentStatus;
  paid_at?: string;
  paid_by?: string;
  notes?: string;
  created_at?: string;
}

export interface PayrollSettlement {
  id: string;
  employee_id: string;
  period: string;
  gross_amount: number;
  advance_amount: number;
  net_amount: number;
  paid_at: string;
  paid_by?: string;
  notes?: string;
}
