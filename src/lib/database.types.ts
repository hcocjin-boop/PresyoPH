export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  __InternalSupabase: {
    PostgrestVersion: '17.1';
  };
  public: {
    Tables: {
      inventory_items: {
        Row: {
          battery_health: number;
          brand: string;
          buy_price_php: number;
          catalog_model_id: string | null;
          cosmetic_grade: string;
          created_at: string;
          device_name: string;
          has_box_and_receipt: boolean;
          has_original_charger_or_cable: boolean;
          id: string;
          is_battery_boosted_or_unknown: boolean;
          issues: string[];
          notes: string | null;
          repair_cost_php: number;
          replaced_parts: string[];
          sold_at: string | null;
          sold_price_php: number | null;
          status: string;
          storage_size: string;
          target_sell_price_php: number;
          updated_at: string;
          user_id: string;
          variant: string;
        };
        Insert: {
          battery_health: number;
          brand: string;
          buy_price_php: number;
          catalog_model_id?: string | null;
          cosmetic_grade: string;
          created_at?: string;
          device_name: string;
          has_box_and_receipt?: boolean;
          has_original_charger_or_cable?: boolean;
          id?: string;
          is_battery_boosted_or_unknown?: boolean;
          issues?: string[];
          notes?: string | null;
          repair_cost_php?: number;
          replaced_parts?: string[];
          sold_at?: string | null;
          sold_price_php?: number | null;
          status?: string;
          storage_size: string;
          target_sell_price_php: number;
          updated_at?: string;
          user_id?: string;
          variant: string;
        };
        Update: {
          battery_health?: number;
          brand?: string;
          buy_price_php?: number;
          catalog_model_id?: string | null;
          cosmetic_grade?: string;
          created_at?: string;
          device_name?: string;
          has_box_and_receipt?: boolean;
          has_original_charger_or_cable?: boolean;
          id?: string;
          is_battery_boosted_or_unknown?: boolean;
          issues?: string[];
          notes?: string | null;
          repair_cost_php?: number;
          replaced_parts?: string[];
          sold_at?: string | null;
          sold_price_php?: number | null;
          status?: string;
          storage_size?: string;
          target_sell_price_php?: number;
          updated_at?: string;
          user_id?: string;
          variant?: string;
        };
        Relationships: [];
      };
      marketplace_leads: {
        Row: {
          appraised_buyers_price: number;
          appraised_sellers_price: number;
          asking_price_php: number | null;
          battery_health: number;
          brand: string;
          catalog_model_id: string | null;
          cosmetic_grade: string;
          created_at: string;
          device_name: string;
          estimated_repair_cost_php: number;
          fb_url: string;
          has_box_and_receipt: boolean;
          has_original_charger_or_cable: boolean;
          id: string;
          is_battery_boosted_or_unknown: boolean;
          issues: string[];
          notes: string | null;
          our_offer_price_php: number;
          raw_caption: string;
          replaced_parts: string[];
          replies: NonNullable<Json>;
          seller_counter_price_php: number | null;
          status: string;
          storage_size: string;
          updated_at: string;
          user_id: string;
          variant: string;
        };
        Insert: {
          appraised_buyers_price?: number;
          appraised_sellers_price?: number;
          asking_price_php?: number | null;
          battery_health: number;
          brand: string;
          catalog_model_id?: string | null;
          cosmetic_grade: string;
          created_at?: string;
          device_name: string;
          estimated_repair_cost_php?: number;
          fb_url?: string;
          has_box_and_receipt?: boolean;
          has_original_charger_or_cable?: boolean;
          id?: string;
          is_battery_boosted_or_unknown?: boolean;
          issues?: string[];
          notes?: string | null;
          our_offer_price_php?: number;
          raw_caption?: string;
          replaced_parts?: string[];
          replies?: NonNullable<Json>;
          seller_counter_price_php?: number | null;
          status?: string;
          storage_size: string;
          updated_at?: string;
          user_id?: string;
          variant: string;
        };
        Update: {
          appraised_buyers_price?: number;
          appraised_sellers_price?: number;
          asking_price_php?: number | null;
          battery_health?: number;
          brand?: string;
          catalog_model_id?: string | null;
          cosmetic_grade?: string;
          created_at?: string;
          device_name?: string;
          estimated_repair_cost_php?: number;
          fb_url?: string;
          has_box_and_receipt?: boolean;
          has_original_charger_or_cable?: boolean;
          id?: string;
          is_battery_boosted_or_unknown?: boolean;
          issues?: string[];
          notes?: string | null;
          our_offer_price_php?: number;
          raw_caption?: string;
          replaced_parts?: string[];
          replies?: NonNullable<Json>;
          seller_counter_price_php?: number | null;
          status?: string;
          storage_size?: string;
          updated_at?: string;
          user_id?: string;
          variant?: string;
        };
        Relationships: [];
      };
      saved_quotes: {
        Row: {
          battery_health: number;
          brand: string;
          buyers_price: number;
          cosmetic_grade: string;
          created_at: string;
          device_name: string;
          grade_label: string;
          id: string;
          is_battery_boosted_or_unknown: boolean;
          issues: string[];
          notes: string | null;
          replaced_parts: string[];
          sellers_price: number;
          storage_size: string;
          user_id: string;
          variant: string;
        };
        Insert: {
          battery_health: number;
          brand: string;
          buyers_price: number;
          cosmetic_grade: string;
          created_at?: string;
          device_name: string;
          grade_label: string;
          id?: string;
          is_battery_boosted_or_unknown?: boolean;
          issues?: string[];
          notes?: string | null;
          replaced_parts?: string[];
          sellers_price: number;
          storage_size: string;
          user_id?: string;
          variant: string;
        };
        Update: {
          battery_health?: number;
          brand?: string;
          buyers_price?: number;
          cosmetic_grade?: string;
          created_at?: string;
          device_name?: string;
          grade_label?: string;
          id?: string;
          is_battery_boosted_or_unknown?: boolean;
          issues?: string[];
          notes?: string | null;
          replaced_parts?: string[];
          sellers_price?: number;
          storage_size?: string;
          user_id?: string;
          variant?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      [_ in never]: never;
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};
