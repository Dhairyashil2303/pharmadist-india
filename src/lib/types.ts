export type PortalRole = "admin" | "distributor" | "salesperson";

export interface UiThemeConfig {
  id: string;
  company_name: string;
  tagline: string;
  logo_url: string | null;
  favicon_url: string | null;
  primary_color: string;
  secondary_color: string;
  canvas_bg: string;
  card_bg: string;
  sidebar_bg: string;
  text_primary: string;
  text_secondary: string;
  border_color: string;
  login_notice_text: string | null;
}

export interface UiNavItem {
  id: string;
  portal_role: PortalRole;
  module_key: string;
  display_label: string;
  route_path: string;
  icon_name: string;
  sort_order: number;
  is_enabled: boolean;
}

export interface SystemLookup {
  id: string;
  lookup_category: string;
  code: string;
  label: string;
  numeric_value: number | null;
  sort_order: number;
  is_active: boolean;
}

export interface UserProfile {
  id: string;
  email: string;
  mobile: string | null;
  full_name: string;
  role: PortalRole;
  parent_distributor_id: string | null;
  can_act_as_salesperson: boolean;
  active_mode: "default" | "field_sales";
  kyc_status: "Draft" | "Pending Verification" | "Approved" | "Rejected";
  kyc_remarks: string | null;
  date_of_birth: string | null;
  is_active: boolean;
}
