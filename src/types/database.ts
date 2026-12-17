export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18";
  };
  graphql_public: {
    Tables: {
      [_ in never]: never;
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      graphql: {
        Args: {
          extensions?: Json;
          operationName?: string;
          query?: string;
          variables?: Json;
        };
        Returns: Json;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
  public: {
    Tables: {
      attempt_questions: {
        Row: {
          answered_at: string | null;
          attempt_id: string;
          id: string;
          is_correct: boolean | null;
          marked_for_review: boolean;
          position: number;
          question_id: string;
          selected_option: string | null;
        };
        ComputedFields: never;
        Insert: {
          answered_at?: string | null;
          attempt_id: string;
          id?: string;
          is_correct?: boolean | null;
          marked_for_review?: boolean;
          position: number;
          question_id: string;
          selected_option?: string | null;
        };
        Update: {
          answered_at?: string | null;
          attempt_id?: string;
          id?: string;
          is_correct?: boolean | null;
          marked_for_review?: boolean;
          position?: number;
          question_id?: string;
          selected_option?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "attempt_questions_attempt_id_fkey";
            columns: ["attempt_id"];
            isOneToOne: false;
            referencedRelation: "attempts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "attempt_questions_question_id_fkey";
            columns: ["question_id"];
            isOneToOne: false;
            referencedRelation: "questions";
            referencedColumns: ["id"];
          },
        ];
      };
      attempts: {
        Row: {
          chapter_id: string | null;
          correct_count: number;
          deadline_at: string | null;
          id: string;
          incorrect_count: number;
          mode: Database["public"]["Enums"]["attempt_mode"];
          skipped_count: number;
          started_at: string;
          status: Database["public"]["Enums"]["attempt_status"];
          subject_id: string | null;
          submitted_at: string | null;
          test_id: string | null;
          total_questions: number;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          chapter_id?: string | null;
          correct_count?: number;
          deadline_at?: string | null;
          id?: string;
          incorrect_count?: number;
          mode: Database["public"]["Enums"]["attempt_mode"];
          skipped_count?: number;
          started_at?: string;
          status?: Database["public"]["Enums"]["attempt_status"];
          subject_id?: string | null;
          submitted_at?: string | null;
          test_id?: string | null;
          total_questions?: number;
          user_id: string;
        };
        Update: {
          chapter_id?: string | null;
          correct_count?: number;
          deadline_at?: string | null;
          id?: string;
          incorrect_count?: number;
          mode?: Database["public"]["Enums"]["attempt_mode"];
          skipped_count?: number;
          started_at?: string;
          status?: Database["public"]["Enums"]["attempt_status"];
          subject_id?: string | null;
          submitted_at?: string | null;
          test_id?: string | null;
          total_questions?: number;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "attempts_chapter_id_fkey";
            columns: ["chapter_id"];
            isOneToOne: false;
            referencedRelation: "chapters";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "attempts_subject_id_fkey";
            columns: ["subject_id"];
            isOneToOne: false;
            referencedRelation: "subjects";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "attempts_test_id_fkey";
            columns: ["test_id"];
            isOneToOne: false;
            referencedRelation: "tests";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "attempts_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      blog_posts: {
        Row: {
          body: string;
          created_at: string;
          created_by: string | null;
          id: string;
          is_published: boolean;
          published_at: string | null;
          slug: string;
          summary: string;
          title: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          body: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          is_published?: boolean;
          published_at?: string | null;
          slug: string;
          summary: string;
          title: string;
          updated_at?: string;
        };
        Update: {
          body?: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          is_published?: boolean;
          published_at?: string | null;
          slug?: string;
          summary?: string;
          title?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "blog_posts_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      bookmarks: {
        Row: {
          created_at: string;
          question_id: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          question_id: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          question_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "bookmarks_question_id_fkey";
            columns: ["question_id"];
            isOneToOne: false;
            referencedRelation: "questions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "bookmarks_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      chapters: {
        Row: {
          created_at: string;
          display_order: number;
          id: string;
          is_active: boolean;
          is_free: boolean;
          name: string;
          subject_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          display_order?: number;
          id?: string;
          is_active?: boolean;
          is_free?: boolean;
          name: string;
          subject_id: string;
        };
        Update: {
          created_at?: string;
          display_order?: number;
          id?: string;
          is_active?: boolean;
          is_free?: boolean;
          name?: string;
          subject_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "chapters_subject_id_fkey";
            columns: ["subject_id"];
            isOneToOne: false;
            referencedRelation: "subjects";
            referencedColumns: ["id"];
          },
        ];
      };
      device_sessions: {
        Row: {
          created_at: string;
          id: string;
          last_seen_at: string;
          revoked_at: string | null;
          token_hash: string;
          user_agent: string | null;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          last_seen_at?: string;
          revoked_at?: string | null;
          token_hash: string;
          user_agent?: string | null;
          user_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          last_seen_at?: string;
          revoked_at?: string | null;
          token_hash?: string;
          user_agent?: string | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "device_sessions_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      payment_events: {
        Row: {
          event_type: string;
          id: string;
          payload: NonNullable<Json>;
          processed_at: string;
          razorpay_event_id: string;
        };
        ComputedFields: never;
        Insert: {
          event_type: string;
          id?: string;
          payload: NonNullable<Json>;
          processed_at?: string;
          razorpay_event_id: string;
        };
        Update: {
          event_type?: string;
          id?: string;
          payload?: NonNullable<Json>;
          processed_at?: string;
          razorpay_event_id?: string;
        };
        Relationships: [];
      };
      payments: {
        Row: {
          amount_paise: number;
          created_at: string;
          currency: string;
          id: string;
          paid_at: string | null;
          plan_id: string;
          razorpay_order_id: string;
          razorpay_payment_id: string | null;
          status: Database["public"]["Enums"]["payment_status"];
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          amount_paise: number;
          created_at?: string;
          currency?: string;
          id?: string;
          paid_at?: string | null;
          plan_id: string;
          razorpay_order_id: string;
          razorpay_payment_id?: string | null;
          status?: Database["public"]["Enums"]["payment_status"];
          user_id: string;
        };
        Update: {
          amount_paise?: number;
          created_at?: string;
          currency?: string;
          id?: string;
          paid_at?: string | null;
          plan_id?: string;
          razorpay_order_id?: string;
          razorpay_payment_id?: string | null;
          status?: Database["public"]["Enums"]["payment_status"];
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "payments_plan_id_fkey";
            columns: ["plan_id"];
            isOneToOne: false;
            referencedRelation: "plans";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "payments_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      plans: {
        Row: {
          created_at: string;
          currency: string;
          description: string | null;
          display_order: number;
          duration_days: number;
          id: string;
          is_active: boolean;
          name: string;
          one_per_student: boolean;
          price_paise: number;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          currency?: string;
          description?: string | null;
          display_order?: number;
          duration_days: number;
          id?: string;
          is_active?: boolean;
          name: string;
          one_per_student?: boolean;
          price_paise: number;
        };
        Update: {
          created_at?: string;
          currency?: string;
          description?: string | null;
          display_order?: number;
          duration_days?: number;
          id?: string;
          is_active?: boolean;
          name?: string;
          one_per_student?: boolean;
          price_paise?: number;
        };
        Relationships: [];
      };
      profiles: {
        Row: {
          city: string | null;
          college_name: string | null;
          created_at: string;
          full_name: string;
          id: string;
          mobile: string | null;
          referral_cashback_paid_at: string | null;
          referral_cashback_paid_by: string | null;
          referral_code: string;
          referral_code_used: string | null;
          referred_by: string | null;
          role: Database["public"]["Enums"]["user_role"];
          state: string | null;
        };
        ComputedFields: never;
        Insert: {
          city?: string | null;
          college_name?: string | null;
          created_at?: string;
          full_name: string;
          id: string;
          mobile?: string | null;
          referral_cashback_paid_at?: string | null;
          referral_cashback_paid_by?: string | null;
          referral_code?: string;
          referral_code_used?: string | null;
          referred_by?: string | null;
          role?: Database["public"]["Enums"]["user_role"];
          state?: string | null;
        };
        Update: {
          city?: string | null;
          college_name?: string | null;
          created_at?: string;
          full_name?: string;
          id?: string;
          mobile?: string | null;
          referral_cashback_paid_at?: string | null;
          referral_cashback_paid_by?: string | null;
          referral_code?: string;
          referral_code_used?: string | null;
          referred_by?: string | null;
          role?: Database["public"]["Enums"]["user_role"];
          state?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "profiles_referral_cashback_paid_by_fkey";
            columns: ["referral_cashback_paid_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "profiles_referred_by_fkey";
            columns: ["referred_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      question_reports: {
        Row: {
          created_at: string;
          id: string;
          question_id: string;
          reason: string;
          resolved_at: string | null;
          resolved_by: string | null;
          status: Database["public"]["Enums"]["report_status"];
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          question_id: string;
          reason: string;
          resolved_at?: string | null;
          resolved_by?: string | null;
          status?: Database["public"]["Enums"]["report_status"];
          user_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          question_id?: string;
          reason?: string;
          resolved_at?: string | null;
          resolved_by?: string | null;
          status?: Database["public"]["Enums"]["report_status"];
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "question_reports_question_id_fkey";
            columns: ["question_id"];
            isOneToOne: false;
            referencedRelation: "questions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "question_reports_resolved_by_fkey";
            columns: ["resolved_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "question_reports_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      question_solutions: {
        Row: {
          correct_option: string;
          explanation: string;
          explanation_image_url: string | null;
          question_id: string;
        };
        ComputedFields: never;
        Insert: {
          correct_option: string;
          explanation: string;
          explanation_image_url?: string | null;
          question_id: string;
        };
        Update: {
          correct_option?: string;
          explanation?: string;
          explanation_image_url?: string | null;
          question_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "question_solutions_question_id_fkey";
            columns: ["question_id"];
            isOneToOne: true;
            referencedRelation: "questions";
            referencedColumns: ["id"];
          },
        ];
      };
      questions: {
        Row: {
          chapter_id: string;
          created_at: string;
          created_by: string | null;
          difficulty: Database["public"]["Enums"]["difficulty"] | null;
          id: string;
          options: NonNullable<Json>;
          paper_position: number | null;
          status: Database["public"]["Enums"]["question_status"];
          stem: string;
          stem_image_url: string | null;
          subject_id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          chapter_id: string;
          created_at?: string;
          created_by?: string | null;
          difficulty?: Database["public"]["Enums"]["difficulty"] | null;
          id?: string;
          options: NonNullable<Json>;
          paper_position?: number | null;
          status?: Database["public"]["Enums"]["question_status"];
          stem: string;
          stem_image_url?: string | null;
          subject_id: string;
          updated_at?: string;
        };
        Update: {
          chapter_id?: string;
          created_at?: string;
          created_by?: string | null;
          difficulty?: Database["public"]["Enums"]["difficulty"] | null;
          id?: string;
          options?: NonNullable<Json>;
          paper_position?: number | null;
          status?: Database["public"]["Enums"]["question_status"];
          stem?: string;
          stem_image_url?: string | null;
          subject_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "questions_chapter_in_subject";
            columns: ["chapter_id", "subject_id"];
            isOneToOne: false;
            referencedRelation: "chapters";
            referencedColumns: ["id", "subject_id"];
          },
          {
            foreignKeyName: "questions_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "questions_subject_id_fkey";
            columns: ["subject_id"];
            isOneToOne: false;
            referencedRelation: "subjects";
            referencedColumns: ["id"];
          },
        ];
      };
      student_exports: {
        Row: {
          admin_id: string | null;
          created_at: string;
          filters: NonNullable<Json>;
          id: string;
          row_count: number;
        };
        ComputedFields: never;
        Insert: {
          admin_id?: string | null;
          created_at?: string;
          filters?: NonNullable<Json>;
          id?: string;
          row_count: number;
        };
        Update: {
          admin_id?: string | null;
          created_at?: string;
          filters?: NonNullable<Json>;
          id?: string;
          row_count?: number;
        };
        Relationships: [
          {
            foreignKeyName: "student_exports_admin_id_fkey";
            columns: ["admin_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      subjects: {
        Row: {
          created_at: string;
          description: string | null;
          display_order: number;
          id: string;
          is_active: boolean;
          is_previous_year: boolean;
          name: string;
          slug: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          description?: string | null;
          display_order?: number;
          id?: string;
          is_active?: boolean;
          is_previous_year?: boolean;
          name: string;
          slug: string;
        };
        Update: {
          created_at?: string;
          description?: string | null;
          display_order?: number;
          id?: string;
          is_active?: boolean;
          is_previous_year?: boolean;
          name?: string;
          slug?: string;
        };
        Relationships: [];
      };
      subscriptions: {
        Row: {
          created_at: string;
          ends_at: string;
          id: string;
          payment_id: string;
          plan_id: string;
          starts_at: string;
          status: Database["public"]["Enums"]["subscription_status"];
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          ends_at: string;
          id?: string;
          payment_id: string;
          plan_id: string;
          starts_at: string;
          status?: Database["public"]["Enums"]["subscription_status"];
          user_id: string;
        };
        Update: {
          created_at?: string;
          ends_at?: string;
          id?: string;
          payment_id?: string;
          plan_id?: string;
          starts_at?: string;
          status?: Database["public"]["Enums"]["subscription_status"];
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "subscriptions_payment_id_fkey";
            columns: ["payment_id"];
            isOneToOne: true;
            referencedRelation: "payments";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "subscriptions_plan_id_fkey";
            columns: ["plan_id"];
            isOneToOne: false;
            referencedRelation: "plans";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "subscriptions_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      tests: {
        Row: {
          chapter_id: string | null;
          created_at: string;
          created_by: string | null;
          description: string | null;
          difficulty: Database["public"]["Enums"]["difficulty"] | null;
          duration_minutes: number;
          id: string;
          is_published: boolean;
          owner_id: string | null;
          question_count: number;
          subject_id: string | null;
          test_type: Database["public"]["Enums"]["test_type"];
          title: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          chapter_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          description?: string | null;
          difficulty?: Database["public"]["Enums"]["difficulty"] | null;
          duration_minutes: number;
          id?: string;
          is_published?: boolean;
          owner_id?: string | null;
          question_count: number;
          subject_id?: string | null;
          test_type: Database["public"]["Enums"]["test_type"];
          title: string;
          updated_at?: string;
        };
        Update: {
          chapter_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          description?: string | null;
          difficulty?: Database["public"]["Enums"]["difficulty"] | null;
          duration_minutes?: number;
          id?: string;
          is_published?: boolean;
          owner_id?: string | null;
          question_count?: number;
          subject_id?: string | null;
          test_type?: Database["public"]["Enums"]["test_type"];
          title?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "tests_chapter_id_fkey";
            columns: ["chapter_id"];
            isOneToOne: false;
            referencedRelation: "chapters";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tests_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tests_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tests_subject_id_fkey";
            columns: ["subject_id"];
            isOneToOne: false;
            referencedRelation: "subjects";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      activate_payment: {
        Args: {
          p_amount_paise?: number;
          p_currency?: string;
          p_event_id?: string;
          p_event_type?: string;
          p_order_id: string;
          p_payload?: Json;
          p_payment_id: string;
        };
        Returns: Json;
      };
      admin_dashboard_stats: {
        Args: Record<PropertyKey, never>;
        Returns: Json;
      };
      admin_export_students: {
        Args: {
          p_admin_id: string;
          p_college?: string;
          p_plan_state?: string;
          p_search?: string;
          p_state?: string;
        };
        Returns: Json;
      };
      admin_import_questions: {
        Args: { p_created_by: string; p_rows: Json };
        Returns: number;
      };
      admin_list_students: {
        Args: {
          p_college?: string;
          p_limit?: number;
          p_offset?: number;
          p_plan_state?: string;
          p_search?: string;
          p_state?: string;
        };
        Returns: Json;
      };
      admin_list_subscriptions: {
        Args: { p_filter?: string; p_limit?: number; p_offset?: number };
        Returns: Json;
      };
      admin_referrals: {
        Args: { p_limit: number };
        Returns: {
          cashback_paid_at: string;
          first_paid_at: string;
          joined_at: string;
          paid_rank: number;
          referrer_code: string;
          referrer_email: string;
          referrer_id: string;
          referrer_mobile: string;
          referrer_name: string;
          student_email: string;
          student_id: string;
          student_name: string;
        }[];
      };
      admin_save_question: {
        Args: {
          p_chapter_id: string;
          p_correct_option: string;
          p_created_by: string;
          p_difficulty: Database["public"]["Enums"]["difficulty"];
          p_explanation: string;
          p_id?: string;
          p_options: Json;
          p_status: Database["public"]["Enums"]["question_status"];
          p_stem: string;
          p_subject_id: string;
        };
        Returns: string;
      };
      admin_set_mobile: {
        Args: { p_mobile: string; p_user_id: string };
        Returns: Json;
      };
      admin_set_referral_cashback: {
        Args: {
          p_admin_id: string;
          p_cap: number;
          p_paid: boolean;
          p_student_id: string;
        };
        Returns: undefined;
      };
      admin_students_matching: {
        Args: {
          p_college?: string;
          p_plan_state?: string;
          p_search?: string;
          p_state?: string;
        };
        Returns: {
          city: string;
          college_name: string;
          created_at: string;
          email: string;
          full_name: string;
          home_state: string;
          id: string;
          mobile: string;
          plan_ends_at: string;
          plan_name: string;
          plan_starts_at: string;
          plan_state: string;
          referral_code_used: string;
        }[];
      };
      admin_validate_student_filters: {
        Args: {
          p_college: string;
          p_plan_state: string;
          p_search: string;
          p_state: string;
        };
        Returns: undefined;
      };
      chapter_is_free: { Args: { p_chapter_id: string }; Returns: boolean };
      close_test_attempt: {
        Args: {
          p_attempt_id: string;
          p_status: Database["public"]["Enums"]["attempt_status"];
        };
        Returns: undefined;
      };
      current_user_has_active_subscription: {
        Args: Record<PropertyKey, never>;
        Returns: boolean;
      };
      finalise_expired_attempts: {
        Args: { p_user_id: string };
        Returns: string;
      };
      finish_practice_attempt: {
        Args: { p_attempt_id: string; p_user_id: string };
        Returns: {
          o_correct: number;
          o_incorrect: number;
          o_skipped: number;
          o_total: number;
        }[];
      };
      has_active_subscription: { Args: { uid: string }; Returns: boolean };
      is_admin: { Args: Record<PropertyKey, never>; Returns: boolean };
      new_referral_code: { Args: Record<PropertyKey, never>; Returns: string };
      normalised_email: { Args: { p_email: string }; Returns: string };
      options_are_valid: {
        Args: { p_correct: string; p_options: Json };
        Returns: boolean;
      };
      person_key: { Args: { p_user_id: string }; Returns: string };
      plan_bought_by_same_person: {
        Args: { p_plan_id: string; p_user_id: string };
        Returns: boolean;
      };
      record_payment_failure: {
        Args: {
          p_event_id: string;
          p_event_type: string;
          p_order_id: string;
          p_payload: Json;
        };
        Returns: Json;
      };
      record_practice_answer: {
        Args: {
          p_attempt_id: string;
          p_question_id: string;
          p_selected: string;
          p_user_id: string;
        };
        Returns: {
          o_correct_option: string;
          o_explanation: string;
          o_is_correct: boolean;
          o_selected: string;
        }[];
      };
      referral_summary: { Args: { p_user_id: string }; Returns: Json };
      rotate_device_session: {
        Args: { p_token_hash: string; p_user_agent: string; p_user_id: string };
        Returns: string;
      };
      save_test_answer: {
        Args: {
          p_attempt_id: string;
          p_marked: boolean;
          p_question_id: string;
          p_selected: string;
          p_user_id: string;
        };
        Returns: string;
      };
      start_own_test: {
        Args: {
          p_chapter_id: string;
          p_daily_limit: number;
          p_difficulty: Database["public"]["Enums"]["difficulty"];
          p_minutes: number;
          p_question_count: number;
          p_subject_id: string;
          p_title: string;
          p_user_id: string;
        };
        Returns: string;
      };
      start_practice_attempt: {
        Args: {
          p_chapter_id?: string;
          p_count: number;
          p_difficulty?: Database["public"]["Enums"]["difficulty"];
          p_subject_id?: string;
          p_user_id: string;
        };
        Returns: string;
      };
      start_test_attempt: {
        Args: { p_test_id: string; p_user_id: string };
        Returns: string;
      };
      student_dashboard_stats: { Args: { p_user_id: string }; Returns: Json };
      subject_is_free: { Args: { p_subject_id: string }; Returns: boolean };
      submit_test_attempt: {
        Args: { p_answers?: Json; p_attempt_id: string; p_user_id: string };
        Returns: {
          o_correct: number;
          o_incorrect: number;
          o_skipped: number;
          o_status: Database["public"]["Enums"]["attempt_status"];
          o_total: number;
        }[];
      };
    };
    Enums: {
      attempt_mode: "practice" | "test";
      attempt_status: "in_progress" | "submitted" | "expired";
      difficulty: "easy" | "medium" | "hard";
      payment_status: "created" | "paid" | "failed" | "refunded";
      question_status: "draft" | "published";
      report_status: "open" | "resolved" | "dismissed";
      subscription_status: "active" | "expired" | "cancelled";
      test_type: "chapter" | "subject" | "mock";
      user_role: "student" | "admin";
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<
  keyof Database,
  "public"
>];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {
      attempt_mode: ["practice", "test"],
      attempt_status: ["in_progress", "submitted", "expired"],
      difficulty: ["easy", "medium", "hard"],
      payment_status: ["created", "paid", "failed", "refunded"],
      question_status: ["draft", "published"],
      report_status: ["open", "resolved", "dismissed"],
      subscription_status: ["active", "expired", "cancelled"],
      test_type: ["chapter", "subject", "mock"],
      user_role: ["student", "admin"],
    },
  },
} as const;
