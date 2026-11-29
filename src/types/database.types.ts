export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          email: string | null;
          created_at: string;
          updated_at: string;
          last_seen_at: string | null;
          name: string;
          handle: string;
          avatar_url: string | null;
          bio: string | null;
          status: string | null;
          phone: string | null;
          date_of_birth: string | null;
          registration_method?: 'google' | 'apple' | 'manual';
        };
        Insert: {
          id: string;
          email?: string | null;
          created_at?: string;
          updated_at?: string;
          last_seen_at?: string | null;
          name: string;
          handle: string;
          avatar_url?: string | null;
          bio?: string | null;
          status?: string | null;
          phone?: string | null;
          date_of_birth?: string | null;
          registration_method?: 'google' | 'apple' | 'manual';
        };
        Update: {
          id?: string;
          email?: string | null;
          created_at?: string;
          updated_at?: string;
          last_seen_at?: string | null;
          name?: string;
          handle?: string;
          avatar_url?: string | null;
          bio?: string | null;
          status?: string | null;
          phone?: string | null;
          date_of_birth?: string | null;
          registration_method?: 'google' | 'apple' | 'manual';
        };
        Relationships: [];
      };
      chats: {
        Row: {
          id: string;
          created_at: string;
          updated_at: string;
          is_group: boolean;
          name: string | null;
          created_by: string | null;
        };
        Insert: {
          id?: string;
          created_at?: string;
          updated_at?: string;
          is_group?: boolean;
          name?: string | null;
          created_by?: string | null;
        };
        Update: {
          id?: string;
          created_at?: string;
          updated_at?: string;
          is_group?: boolean;
          name?: string | null;
          created_by?: string | null;
        };
        Relationships: [];
      };
      chat_members: {
        Row: {
          chat_id: string;
          user_id: string;
          joined_at: string;
        };
        Insert: {
          chat_id: string;
          user_id: string;
          joined_at?: string;
        };
        Update: {
          chat_id?: string;
          user_id?: string;
          joined_at?: string;
        };
        Relationships: [];
      };
      messages: {
        Row: {
          id: string;
          created_at: string;
          chat_id: string;
          sender_id: string;
          content: string;
          media_url: string | null;
          is_read: boolean;
        };
        Insert: {
          id?: string;
          created_at?: string;
          chat_id: string;
          sender_id: string;
          content: string;
          media_url?: string | null;
          is_read?: boolean;
        };
        Update: {
          id?: string;
          created_at?: string;
          chat_id?: string;
          sender_id?: string;
          content?: string;
          media_url?: string | null;
          is_read?: boolean;
        };
        Relationships: [];
      };
      stories: {
        Row: {
          id: string;
          created_at: string;
          user_id: string;
          media_url: string;
          media_type: 'image' | 'video';
          caption: string | null;
          expires_at: string;
        };
        Insert: {
          id?: string;
          created_at?: string;
          user_id: string;
          media_url: string;
          media_type: 'image' | 'video';
          caption?: string | null;
          expires_at?: string;
        };
        Update: {
          id?: string;
          created_at?: string;
          user_id?: string;
          media_url?: string;
          media_type?: 'image' | 'video';
          caption?: string | null;
          expires_at?: string;
        };
        Relationships: [];
      };
      blocked_users: {
        Row: {
          id: string;
          created_at: string;
          blocker_id: string;
          blocked_id: string;
        };
        Insert: {
          id?: string;
          created_at?: string;
          blocker_id: string;
          blocked_id: string;
        };
        Update: {
          id?: string;
          created_at?: string;
          blocker_id?: string;
          blocked_id?: string;
        };
        Relationships: [];
      };
      reports: {
        Row: {
          id: string;
          created_at: string;
          reporter_id: string;
          reported_id: string;
          reason: string;
          details: string | null;
          status: string;
        };
        Insert: {
          id?: string;
          created_at?: string;
          reporter_id: string;
          reported_id: string;
          reason: string;
          details?: string | null;
          status?: string;
        };
        Update: {
          id?: string;
          created_at?: string;
          reporter_id?: string;
          reported_id?: string;
          reason?: string;
          details?: string | null;
          status?: string;
        };
        Relationships: [];
      };
      favorite_contacts: {
        Row: {
          id: string;
          created_at: string;
          user_id: string;
          contact_id: string;
        };
        Insert: {
          id?: string;
          created_at?: string;
          user_id: string;
          contact_id: string;
        };
        Update: {
          id?: string;
          created_at?: string;
          user_id?: string;
          contact_id?: string;
        };
        Relationships: [];
      };
      wallets: {
        Row: {
          id: string;
          created_at: string;
          updated_at: string;
          user_id: string;
          balance: number;
          currency: string;
          account_number: string;
          iban?: string | null;
          tier: string;
        };
        Insert: {
          id?: string;
          created_at?: string;
          updated_at?: string;
          user_id: string;
          balance?: number;
          currency?: string;
          account_number: string;
          iban?: string | null;
          tier?: string;
        };
        Update: {
          id?: string;
          created_at?: string;
          updated_at?: string;
          user_id?: string;
          balance?: number;
          currency?: string;
          account_number?: string;
          iban?: string | null;
          tier?: string;
        };
        Relationships: [];
      };
      wallet_transactions: {
        Row: {
          id: string;
          created_at: string;
          wallet_id: string;
          user_id: string;
          recipient_id: string | null;
          recipient_name: string | null;
          type: 'topup' | 'transfer_out' | 'transfer_in';
          amount: number;
          description: string | null;
          status: string;
        };
        Insert: {
          id?: string;
          created_at?: string;
          wallet_id: string;
          user_id: string;
          recipient_id?: string | null;
          recipient_name?: string | null;
          type: 'topup' | 'transfer_out' | 'transfer_in';
          amount: number;
          description?: string | null;
          status?: string;
        };
        Update: {
          id?: string;
          created_at?: string;
          wallet_id?: string;
          user_id?: string;
          recipient_id?: string | null;
          recipient_name?: string | null;
          type?: 'topup' | 'transfer_out' | 'transfer_in';
          amount?: number;
          description?: string | null;
          status?: string;
        };
        Relationships: [];
      };
      user_bank_accounts: {
        Row: {
          id: string;
          created_at: string;
          user_id: string;
          bank_name: string;
          account_number: string;
          account_name: string;
          bank_code: string | null;
          is_primary: boolean;
          is_active: boolean;
        };
        Insert: {
          id?: string;
          created_at?: string;
          user_id: string;
          bank_name?: string;
          account_number: string;
          account_name: string;
          bank_code?: string | null;
          is_primary?: boolean;
          is_active?: boolean;
        };
        Update: {
          id?: string;
          created_at?: string;
          user_id?: string;
          bank_name?: string;
          account_number?: string;
          account_name?: string;
          bank_code?: string | null;
          is_primary?: boolean;
          is_active?: boolean;
        };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      get_or_create_direct_chat: {
        Args: {
          recipient_id: string;
        };
        Returns: string;
      };
      is_chat_member: {
        Args: {
          check_chat_id: string;
          check_user_id?: string;
        };
        Returns: boolean;
      };
      top_up_wallet: {
        Args: {
          p_amount: number;
          p_description?: string;
        };
        Returns: { success: boolean; new_balance?: number; error?: string };
      };
      transfer_wallet_funds: {
        Args: {
          p_recipient_id: string;
          p_amount: number;
          p_note?: string;
        };
        Returns: { success: boolean; new_balance?: number; error?: string };
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

export type ProfileRow = Database['public']['Tables']['profiles']['Row'];
export type MessageRow = Database['public']['Tables']['messages']['Row'];
export type StoryRow = Database['public']['Tables']['stories']['Row'];
export type ChatRow = Database['public']['Tables']['chats']['Row'];
export type BlockedUserRow = Database['public']['Tables']['blocked_users']['Row'];
export type ReportRow = Database['public']['Tables']['reports']['Row'];
export type FavoriteContactRow = Database['public']['Tables']['favorite_contacts']['Row'];
export type WalletRow = Database['public']['Tables']['wallets']['Row'];
export type WalletTransactionRow = Database['public']['Tables']['wallet_transactions']['Row'];
export type UserBankAccountRow = Database['public']['Tables']['user_bank_accounts']['Row'];


