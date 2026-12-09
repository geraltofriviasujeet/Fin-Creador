export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      account_opening_moves: {
        Row: {
          account_id: string
          created_at: string
          entries_added: number
          entries_counted: number
          id: string
          new_opening_date: string
          new_opening_minor: number
          old_opening_date: string
          old_opening_minor: number
          request_key: string
          user_id: string
        }
        Insert: {
          account_id: string
          created_at?: string
          entries_added: number
          entries_counted: number
          id?: string
          new_opening_date: string
          new_opening_minor: number
          old_opening_date: string
          old_opening_minor: number
          request_key: string
          user_id?: string
        }
        Update: {
          account_id?: string
          created_at?: string
          entries_added?: number
          entries_counted?: number
          id?: string
          new_opening_date?: string
          new_opening_minor?: number
          old_opening_date?: string
          old_opening_minor?: number
          request_key?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "account_opening_moves_account_owned"
            columns: ["account_id", "user_id"]
            isOneToOne: false
            referencedRelation: "account_balances"
            referencedColumns: ["account_id", "user_id"]
          },
          {
            foreignKeyName: "account_opening_moves_account_owned"
            columns: ["account_id", "user_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      accounts: {
        Row: {
          archived_at: string | null
          bank_type: string | null
          created_at: string
          currency: string
          id: string
          institution: string | null
          kind: string
          last4: string | null
          name: string
          opening_balance_date: string
          opening_balance_minor: number
          updated_at: string
          user_id: string
        }
        Insert: {
          archived_at?: string | null
          bank_type?: string | null
          created_at?: string
          currency: string
          id?: string
          institution?: string | null
          kind: string
          last4?: string | null
          name: string
          opening_balance_date: string
          opening_balance_minor?: number
          updated_at?: string
          user_id?: string
        }
        Update: {
          archived_at?: string | null
          bank_type?: string | null
          created_at?: string
          currency?: string
          id?: string
          institution?: string | null
          kind?: string
          last4?: string | null
          name?: string
          opening_balance_date?: string
          opening_balance_minor?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      ai_conversations: {
        Row: {
          created_at: string
          id: string
          last_message_at: string
          title: string
          turn_count: number
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          last_message_at?: string
          title: string
          turn_count?: number
          user_id?: string
        }
        Update: {
          created_at?: string
          id?: string
          last_message_at?: string
          title?: string
          turn_count?: number
          user_id?: string
        }
        Relationships: []
      }
      ai_messages: {
        Row: {
          answer: string
          as_of: string
          card: Json | null
          citations: Json | null
          conversation_id: string
          created_at: string
          id: string
          periods: unknown[]
          plan: Json | null
          question: string
          request_id: string | null
          sent_descriptions: boolean
          seq: number
          tax: Json | null
          tools: string[]
          user_id: string
        }
        Insert: {
          answer: string
          as_of: string
          card?: Json | null
          citations?: Json | null
          conversation_id: string
          created_at?: string
          id?: string
          periods?: unknown[]
          plan?: Json | null
          question: string
          request_id?: string | null
          sent_descriptions?: boolean
          seq: number
          tax?: Json | null
          tools?: string[]
          user_id: string
        }
        Update: {
          answer?: string
          as_of?: string
          card?: Json | null
          citations?: Json | null
          conversation_id?: string
          created_at?: string
          id?: string
          periods?: unknown[]
          plan?: Json | null
          question?: string
          request_id?: string | null
          sent_descriptions?: boolean
          seq?: number
          tax?: Json | null
          tools?: string[]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_messages_conversation"
            columns: ["conversation_id", "user_id"]
            isOneToOne: false
            referencedRelation: "ai_conversations"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "ai_messages_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: true
            referencedRelation: "roma_usage"
            referencedColumns: ["id"]
          },
        ]
      }
      action_attempts: {
        Row: {
          action: string
          created_at: string
          id: number
          user_id: string
        }
        Insert: {
          action: string
          created_at?: string
          id?: never
          user_id: string
        }
        Update: {
          action?: string
          created_at?: string
          id?: never
          user_id?: string
        }
        Relationships: []
      }
      admins: {
        Row: {
          created_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          user_id?: string
        }
        Relationships: []
      }
      app_activity_days: {
        Row: {
          app_lock_on: boolean | null
          app_version: string
          day: string
          platform: string
          reminders_on: boolean | null
          user_id: string
        }
        Insert: {
          app_lock_on?: boolean | null
          app_version: string
          day: string
          platform: string
          reminders_on?: boolean | null
          user_id: string
        }
        Update: {
          app_lock_on?: boolean | null
          app_version?: string
          day?: string
          platform?: string
          reminders_on?: boolean | null
          user_id?: string
        }
        Relationships: []
      }
      borrowings: {
        Row: {
          account_id: string
          amount_to_return_minor: number
          archived_at: string | null
          borrowed_minor: number
          created_at: string
          currency: string
          id: string
          idempotency_key: string
          instalment_count: number | null
          lender: string
          reason: string | null
          receipt_transaction_id: string | null
          received_on: string | null
          relationship: string | null
          repay_from_account_id: string | null
          return_on: string | null
          return_plan: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          account_id: string
          amount_to_return_minor: number
          archived_at?: string | null
          borrowed_minor: number
          created_at?: string
          currency: string
          id?: string
          idempotency_key: string
          instalment_count?: number | null
          lender: string
          reason?: string | null
          receipt_transaction_id?: string | null
          received_on?: string | null
          relationship?: string | null
          repay_from_account_id?: string | null
          return_on?: string | null
          return_plan?: string | null
          updated_at?: string
          user_id?: string
        }
        Update: {
          account_id?: string
          amount_to_return_minor?: number
          archived_at?: string | null
          borrowed_minor?: number
          created_at?: string
          currency?: string
          id?: string
          idempotency_key?: string
          instalment_count?: number | null
          lender?: string
          reason?: string | null
          receipt_transaction_id?: string | null
          received_on?: string | null
          relationship?: string | null
          repay_from_account_id?: string | null
          return_on?: string | null
          return_plan?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "borrowings_account_owned"
            columns: ["account_id", "user_id"]
            isOneToOne: false
            referencedRelation: "account_balances"
            referencedColumns: ["account_id", "user_id"]
          },
          {
            foreignKeyName: "borrowings_account_owned"
            columns: ["account_id", "user_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "borrowings_receipt_owned"
            columns: ["receipt_transaction_id", "user_id"]
            isOneToOne: false
            referencedRelation: "transactions"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "borrowings_repay_from_owned"
            columns: ["repay_from_account_id", "user_id"]
            isOneToOne: false
            referencedRelation: "account_balances"
            referencedColumns: ["account_id", "user_id"]
          },
          {
            foreignKeyName: "borrowings_repay_from_owned"
            columns: ["repay_from_account_id", "user_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      budgets: {
        Row: {
          amount_minor: number
          category_id: string
          created_at: string
          currency: string
          effective_from: string
          id: string
          updated_at: string
          user_id: string
        }
        Insert: {
          amount_minor: number
          category_id: string
          created_at?: string
          currency: string
          effective_from: string
          id?: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          amount_minor?: number
          category_id?: string
          created_at?: string
          currency?: string
          effective_from?: string
          id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "budgets_category_owned"
            columns: ["category_id", "user_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      card_statements: {
        Row: {
          card_id: string
          created_at: string
          difference_minor: number
          difference_transaction_id: string | null
          due_date: string
          emi_included_minor: number
          id: string
          idempotency_key: string
          minimum_minor: number
          owed_at_statement_minor: number | null
          statement_date: string
          total_minor: number
          user_id: string
        }
        Insert: {
          card_id: string
          created_at?: string
          difference_minor?: number
          difference_transaction_id?: string | null
          due_date: string
          emi_included_minor?: number
          id?: string
          idempotency_key: string
          minimum_minor?: number
          owed_at_statement_minor?: number | null
          statement_date: string
          total_minor: number
          user_id?: string
        }
        Update: {
          card_id?: string
          created_at?: string
          difference_minor?: number
          difference_transaction_id?: string | null
          due_date?: string
          emi_included_minor?: number
          id?: string
          idempotency_key?: string
          minimum_minor?: number
          owed_at_statement_minor?: number | null
          statement_date?: string
          total_minor?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "card_statements_card_owned"
            columns: ["card_id", "user_id"]
            isOneToOne: false
            referencedRelation: "credit_cards"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "card_statements_difference_owned"
            columns: ["difference_transaction_id", "user_id"]
            isOneToOne: false
            referencedRelation: "transactions"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      categories: {
        Row: {
          archived_at: string | null
          created_at: string
          default_account_id: string | null
          icon: string | null
          id: string
          is_default: boolean
          key: string | null
          kind: string
          name: string
          source_type: string | null
          system_key: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          archived_at?: string | null
          created_at?: string
          default_account_id?: string | null
          icon?: string | null
          id?: string
          is_default?: boolean
          key?: string | null
          kind: string
          name: string
          source_type?: string | null
          system_key?: string | null
          updated_at?: string
          user_id?: string
        }
        Update: {
          archived_at?: string | null
          created_at?: string
          default_account_id?: string | null
          icon?: string | null
          id?: string
          is_default?: boolean
          key?: string | null
          kind?: string
          name?: string
          source_type?: string | null
          system_key?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "categories_default_account_owned"
            columns: ["default_account_id", "user_id"]
            isOneToOne: false
            referencedRelation: "account_balances"
            referencedColumns: ["account_id", "user_id"]
          },
          {
            foreignKeyName: "categories_default_account_owned"
            columns: ["default_account_id", "user_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      client_errors: {
        Row: {
          app_version: string
          created_at: string
          error_code: string
          id: string
          platform: string
          screen: string
          user_id: string | null
        }
        Insert: {
          app_version: string
          created_at?: string
          error_code: string
          id?: string
          platform: string
          screen: string
          user_id?: string | null
        }
        Update: {
          app_version?: string
          created_at?: string
          error_code?: string
          id?: string
          platform?: string
          screen?: string
          user_id?: string | null
        }
        Relationships: []
      }
      credit_cards: {
        Row: {
          account_id: string
          archived_at: string | null
          created_at: string
          currency: string
          due_day: number
          id: string
          idempotency_key: string
          issuer: string
          limit_minor: number
          nickname: string | null
          opening_owed_minor: number
          product: string | null
          product_other: boolean
          statement_day: number
          tracking_started_on: string
          updated_at: string
          user_id: string
        }
        Insert: {
          account_id: string
          archived_at?: string | null
          created_at?: string
          currency: string
          due_day: number
          id?: string
          idempotency_key: string
          issuer: string
          limit_minor: number
          nickname?: string | null
          opening_owed_minor: number
          product?: string | null
          product_other?: boolean
          statement_day: number
          tracking_started_on: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          account_id?: string
          archived_at?: string | null
          created_at?: string
          currency?: string
          due_day?: number
          id?: string
          idempotency_key?: string
          issuer?: string
          limit_minor?: number
          nickname?: string | null
          opening_owed_minor?: number
          product?: string | null
          product_other?: boolean
          statement_day?: number
          tracking_started_on?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "credit_cards_account_owned"
            columns: ["account_id", "user_id"]
            isOneToOne: false
            referencedRelation: "account_balances"
            referencedColumns: ["account_id", "user_id"]
          },
          {
            foreignKeyName: "credit_cards_account_owned"
            columns: ["account_id", "user_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      due_items: {
        Row: {
          amount_due_minor: number
          borrowing_id: string | null
          card_statement_id: string | null
          created_at: string
          currency: string
          due_date: string
          id: string
          interest_minor: number | null
          kind: string
          loan_id: string | null
          minimum_due_minor: number | null
          pay_from_account_id: string | null
          planned_account_id: string | null
          planned_on: string | null
          seq: number
          status: string
          statutory_due_id: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          amount_due_minor: number
          borrowing_id?: string | null
          card_statement_id?: string | null
          created_at?: string
          currency: string
          due_date: string
          id?: string
          interest_minor?: number | null
          kind: string
          loan_id?: string | null
          minimum_due_minor?: number | null
          pay_from_account_id?: string | null
          planned_account_id?: string | null
          planned_on?: string | null
          seq: number
          status?: string
          statutory_due_id?: string | null
          updated_at?: string
          user_id?: string
        }
        Update: {
          amount_due_minor?: number
          borrowing_id?: string | null
          card_statement_id?: string | null
          created_at?: string
          currency?: string
          due_date?: string
          id?: string
          interest_minor?: number | null
          kind?: string
          loan_id?: string | null
          minimum_due_minor?: number | null
          pay_from_account_id?: string | null
          planned_account_id?: string | null
          planned_on?: string | null
          seq?: number
          status?: string
          statutory_due_id?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "due_items_borrowing_owned"
            columns: ["borrowing_id", "user_id"]
            isOneToOne: false
            referencedRelation: "borrowings"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "due_items_card_statement_owned"
            columns: ["card_statement_id", "user_id"]
            isOneToOne: false
            referencedRelation: "card_statements"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "due_items_loan_owned"
            columns: ["loan_id", "user_id"]
            isOneToOne: false
            referencedRelation: "loans"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "due_items_pay_from_owned"
            columns: ["pay_from_account_id", "user_id"]
            isOneToOne: false
            referencedRelation: "account_balances"
            referencedColumns: ["account_id", "user_id"]
          },
          {
            foreignKeyName: "due_items_pay_from_owned"
            columns: ["pay_from_account_id", "user_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "due_items_planned_account_owned"
            columns: ["planned_account_id", "user_id"]
            isOneToOne: false
            referencedRelation: "account_balances"
            referencedColumns: ["account_id", "user_id"]
          },
          {
            foreignKeyName: "due_items_planned_account_owned"
            columns: ["planned_account_id", "user_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "due_items_statutory_owned"
            columns: ["statutory_due_id", "user_id"]
            isOneToOne: false
            referencedRelation: "statutory_dues"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      due_payments: {
        Row: {
          account_id: string
          allows_parts: boolean
          capitalised_minor: number
          created_at: string
          due_item_id: string
          fees_minor: number
          id: string
          idempotency_key: string
          interest_minor: number
          paid_on: string
          principal_minor: number
          replaces_id: string | null
          user_id: string
          void_idempotency_key: string | null
          void_reason: string | null
          voided_at: string | null
        }
        Insert: {
          account_id: string
          allows_parts?: boolean
          capitalised_minor?: number
          created_at?: string
          due_item_id: string
          fees_minor?: number
          id?: string
          idempotency_key: string
          interest_minor?: number
          paid_on: string
          principal_minor?: number
          replaces_id?: string | null
          user_id?: string
          void_idempotency_key?: string | null
          void_reason?: string | null
          voided_at?: string | null
        }
        Update: {
          account_id?: string
          allows_parts?: boolean
          capitalised_minor?: number
          created_at?: string
          due_item_id?: string
          fees_minor?: number
          id?: string
          idempotency_key?: string
          interest_minor?: number
          paid_on?: string
          principal_minor?: number
          replaces_id?: string | null
          user_id?: string
          void_idempotency_key?: string | null
          void_reason?: string | null
          voided_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "due_payments_account_owned"
            columns: ["account_id", "user_id"]
            isOneToOne: false
            referencedRelation: "account_balances"
            referencedColumns: ["account_id", "user_id"]
          },
          {
            foreignKeyName: "due_payments_account_owned"
            columns: ["account_id", "user_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "due_payments_item_owned"
            columns: ["due_item_id", "user_id"]
            isOneToOne: false
            referencedRelation: "borrowing_due_progress"
            referencedColumns: ["due_item_id", "user_id"]
          },
          {
            foreignKeyName: "due_payments_item_owned"
            columns: ["due_item_id", "user_id"]
            isOneToOne: false
            referencedRelation: "card_bill_progress"
            referencedColumns: ["due_item_id", "user_id"]
          },
          {
            foreignKeyName: "due_payments_item_owned"
            columns: ["due_item_id", "user_id"]
            isOneToOne: false
            referencedRelation: "due_items"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "due_payments_item_owned"
            columns: ["due_item_id", "user_id"]
            isOneToOne: false
            referencedRelation: "statutory_due_progress"
            referencedColumns: ["due_item_id", "user_id"]
          },
          {
            foreignKeyName: "due_payments_replaces_owned"
            columns: ["replaces_id", "user_id"]
            isOneToOne: false
            referencedRelation: "due_payments"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      feedback: {
        Row: {
          app_version: string
          created_at: string
          id: string
          kind: string
          message: string
          platform: string
          rating: number | null
          status: string
          user_id: string
        }
        Insert: {
          app_version: string
          created_at?: string
          id?: string
          kind: string
          message: string
          platform: string
          rating?: number | null
          status?: string
          user_id?: string
        }
        Update: {
          app_version?: string
          created_at?: string
          id?: string
          kind?: string
          message?: string
          platform?: string
          rating?: number | null
          status?: string
          user_id?: string
        }
        Relationships: []
      }
      fixed_deposits: {
        Row: {
          archived_at: string | null
          bank: string
          compounding: string
          created_at: string
          id: string
          idempotency_key: string
          label: string | null
          maturity_date: string
          principal_minor: number
          rate_bps: number
          start_date: string
          updated_at: string
          user_id: string
        }
        Insert: {
          archived_at?: string | null
          bank: string
          compounding?: string
          created_at?: string
          id?: string
          idempotency_key: string
          label?: string | null
          maturity_date: string
          principal_minor: number
          rate_bps: number
          start_date: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          archived_at?: string | null
          bank?: string
          compounding?: string
          created_at?: string
          id?: string
          idempotency_key?: string
          label?: string | null
          maturity_date?: string
          principal_minor?: number
          rate_bps?: number
          start_date?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      goals: {
        Row: {
          archived_at: string | null
          created_at: string
          currency: string
          details: Json
          id: string
          idempotency_key: string
          name: string
          plan_message_id: string | null
          saved_amount_minor: number
          target_amount_minor: number
          target_date: string | null
          type: string
          updated_at: string
          user_id: string
        }
        Insert: {
          archived_at?: string | null
          created_at?: string
          currency: string
          details: Json
          id?: string
          idempotency_key: string
          name: string
          plan_message_id?: string | null
          saved_amount_minor?: number
          target_amount_minor: number
          target_date?: string | null
          type: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          archived_at?: string | null
          created_at?: string
          currency?: string
          details?: Json
          id?: string
          idempotency_key?: string
          name?: string
          plan_message_id?: string | null
          saved_amount_minor?: number
          target_amount_minor?: number
          target_date?: string | null
          type?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "goals_plan_message_id_fkey"
            columns: ["plan_message_id"]
            isOneToOne: false
            referencedRelation: "ai_messages"
            referencedColumns: ["id"]
          },
        ]
      }
      import_category_usage: {
        Row: {
          cost_usd: number | null
          created_at: string
          ended_at: string | null
          id: string
          input_tokens: number | null
          model: string
          output_tokens: number | null
          provider: string
          reserved_usd: number
          status: string
          user_id: string | null
        }
        Insert: {
          cost_usd?: number | null
          created_at?: string
          ended_at?: string | null
          id?: string
          input_tokens?: number | null
          model: string
          output_tokens?: number | null
          provider: string
          reserved_usd: number
          status?: string
          user_id?: string | null
        }
        Update: {
          cost_usd?: number | null
          created_at?: string
          ended_at?: string | null
          id?: string
          input_tokens?: number | null
          model?: string
          output_tokens?: number | null
          provider?: string
          reserved_usd?: number
          status?: string
          user_id?: string | null
        }
        Relationships: []
      }
      instruments: {
        Row: {
          created_at: string
          fund_house: string | null
          id: string
          isin: string | null
          kind: string
          last_price_scaled: number
          name: string
          payout: string | null
          plan: string | null
          price_date: string
          scheme_category: string | null
          scheme_type: string | null
          sip_eligible: boolean | null
          source: string
          source_code: string
          symbol: string | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          fund_house?: string | null
          id?: string
          isin?: string | null
          kind: string
          last_price_scaled: number
          name: string
          payout?: string | null
          plan?: string | null
          price_date: string
          scheme_category?: string | null
          scheme_type?: string | null
          sip_eligible?: boolean | null
          source: string
          source_code: string
          symbol?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          fund_house?: string | null
          id?: string
          isin?: string | null
          kind?: string
          last_price_scaled?: number
          name?: string
          payout?: string | null
          plan?: string | null
          price_date?: string
          scheme_category?: string | null
          scheme_type?: string | null
          sip_eligible?: boolean | null
          source?: string
          source_code?: string
          symbol?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      investment_sales: {
        Row: {
          account_id: string | null
          created_at: string
          id: string
          idempotency_key: string
          instrument_id: string
          price_scaled: number
          sold_on: string
          transaction_id: string | null
          units_scaled: number
          updated_at: string
          user_id: string
        }
        Insert: {
          account_id?: string | null
          created_at?: string
          id?: string
          idempotency_key: string
          instrument_id: string
          price_scaled: number
          sold_on: string
          transaction_id?: string | null
          units_scaled: number
          updated_at?: string
          user_id?: string
        }
        Update: {
          account_id?: string | null
          created_at?: string
          id?: string
          idempotency_key?: string
          instrument_id?: string
          price_scaled?: number
          sold_on?: string
          transaction_id?: string | null
          units_scaled?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "investment_sales_instrument_id_fkey"
            columns: ["instrument_id"]
            isOneToOne: false
            referencedRelation: "instruments"
            referencedColumns: ["id"]
          },
        ]
      }
      investment_sip_skips: {
        Row: {
          created_at: string
          id: string
          idempotency_key: string
          occurrence_date: string
          reason: string | null
          sip_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          idempotency_key: string
          occurrence_date: string
          reason?: string | null
          sip_id: string
          user_id?: string
        }
        Update: {
          created_at?: string
          id?: string
          idempotency_key?: string
          occurrence_date?: string
          reason?: string | null
          sip_id?: string
          user_id?: string
        }
        Relationships: []
      }
      investment_sips: {
        Row: {
          account_id: string | null
          amount_minor: number
          created_at: string
          day_of_month: number
          end_date: string | null
          id: string
          idempotency_key: string
          instrument_id: string
          paused_on: string | null
          start_date: string
          updated_at: string
          user_id: string
        }
        Insert: {
          account_id?: string | null
          amount_minor: number
          created_at?: string
          day_of_month: number
          end_date?: string | null
          id?: string
          idempotency_key: string
          instrument_id: string
          paused_on?: string | null
          start_date: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          account_id?: string | null
          amount_minor?: number
          created_at?: string
          day_of_month?: number
          end_date?: string | null
          id?: string
          idempotency_key?: string
          instrument_id?: string
          paused_on?: string | null
          start_date?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "investment_sips_instrument_id_fkey"
            columns: ["instrument_id"]
            isOneToOne: false
            referencedRelation: "instruments"
            referencedColumns: ["id"]
          },
        ]
      }
      investments: {
        Row: {
          account_id: string | null
          archived_at: string | null
          buy_date: string
          buy_price_scaled: number
          created_at: string
          id: string
          idempotency_key: string
          instrument_id: string
          isin_at_entry: string | null
          sip_date: string | null
          sip_id: string | null
          transaction_id: string | null
          units_scaled: number
          updated_at: string
          user_id: string
        }
        Insert: {
          account_id?: string | null
          archived_at?: string | null
          buy_date: string
          buy_price_scaled: number
          created_at?: string
          id?: string
          idempotency_key: string
          instrument_id: string
          isin_at_entry?: string | null
          sip_date?: string | null
          sip_id?: string | null
          transaction_id?: string | null
          units_scaled: number
          updated_at?: string
          user_id?: string
        }
        Update: {
          account_id?: string | null
          archived_at?: string | null
          buy_date?: string
          buy_price_scaled?: number
          created_at?: string
          id?: string
          idempotency_key?: string
          instrument_id?: string
          isin_at_entry?: string | null
          sip_date?: string | null
          sip_id?: string | null
          transaction_id?: string | null
          units_scaled?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "investments_instrument_id_fkey"
            columns: ["instrument_id"]
            isOneToOne: false
            referencedRelation: "instruments"
            referencedColumns: ["id"]
          },
        ]
      }
      knowledge_chunks: {
        Row: {
          content: string
          created_at: string
          document_id: string
          embedding: string
          id: string
          seq: number
        }
        Insert: {
          content: string
          created_at?: string
          document_id: string
          embedding: string
          id?: string
          seq: number
        }
        Update: {
          content?: string
          created_at?: string
          document_id?: string
          embedding?: string
          id?: string
          seq?: number
        }
        Relationships: [
          {
            foreignKeyName: "knowledge_chunks_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "knowledge_documents"
            referencedColumns: ["id"]
          },
        ]
      }
      knowledge_documents: {
        Row: {
          approved_at: string | null
          based_on_publisher: string | null
          content_hash: string
          content_kind: string
          created_at: string
          financial_year: string | null
          id: string
          link_permission_pending: boolean
          published_on: string | null
          publisher: string
          read_more_url: string | null
          reuse_terms: string
          reuse_terms_checked_on: string
          reuse_terms_url: string | null
          slug: string
          source_url: string | null
          status: string
          title: string
          updated_at: string
          verified_on: string
        }
        Insert: {
          approved_at?: string | null
          based_on_publisher?: string | null
          content_hash: string
          content_kind: string
          created_at?: string
          financial_year?: string | null
          id?: string
          link_permission_pending?: boolean
          published_on?: string | null
          publisher: string
          read_more_url?: string | null
          reuse_terms: string
          reuse_terms_checked_on: string
          reuse_terms_url?: string | null
          slug: string
          source_url?: string | null
          status?: string
          title: string
          updated_at?: string
          verified_on: string
        }
        Update: {
          approved_at?: string | null
          based_on_publisher?: string | null
          content_hash?: string
          content_kind?: string
          created_at?: string
          financial_year?: string | null
          id?: string
          link_permission_pending?: boolean
          published_on?: string | null
          publisher?: string
          read_more_url?: string | null
          reuse_terms?: string
          reuse_terms_checked_on?: string
          reuse_terms_url?: string | null
          slug?: string
          source_url?: string | null
          status?: string
          title?: string
          updated_at?: string
          verified_on?: string
        }
        Relationships: []
      }
      lending_events: {
        Row: {
          created_at: string
          id: string
          idempotency_key: string
          kind: string
          lending_id: string
          transaction_id: string
          user_id: string
          void_idempotency_key: string | null
          void_reason: string | null
          voided_at: string | null
        }
        Insert: {
          created_at?: string
          id?: string
          idempotency_key: string
          kind: string
          lending_id: string
          transaction_id: string
          user_id?: string
          void_idempotency_key?: string | null
          void_reason?: string | null
          voided_at?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          idempotency_key?: string
          kind?: string
          lending_id?: string
          transaction_id?: string
          user_id?: string
          void_idempotency_key?: string | null
          void_reason?: string | null
          voided_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "lending_events_lending_owned"
            columns: ["lending_id", "user_id"]
            isOneToOne: false
            referencedRelation: "lending_progress"
            referencedColumns: ["lending_id", "user_id"]
          },
          {
            foreignKeyName: "lending_events_lending_owned"
            columns: ["lending_id", "user_id"]
            isOneToOne: false
            referencedRelation: "lendings"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "lending_events_transaction_owned"
            columns: ["transaction_id", "user_id"]
            isOneToOne: false
            referencedRelation: "transactions"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      lendings: {
        Row: {
          account_id: string
          created_at: string
          currency: string
          expected_on: string | null
          id: string
          idempotency_key: string
          lend_transaction_id: string
          note: string | null
          person: string
          updated_at: string
          user_id: string
          void_idempotency_key: string | null
          void_reason: string | null
          voided_at: string | null
        }
        Insert: {
          account_id: string
          created_at?: string
          currency: string
          expected_on?: string | null
          id?: string
          idempotency_key: string
          lend_transaction_id: string
          note?: string | null
          person: string
          updated_at?: string
          user_id?: string
          void_idempotency_key?: string | null
          void_reason?: string | null
          voided_at?: string | null
        }
        Update: {
          account_id?: string
          created_at?: string
          currency?: string
          expected_on?: string | null
          id?: string
          idempotency_key?: string
          lend_transaction_id?: string
          note?: string | null
          person?: string
          updated_at?: string
          user_id?: string
          void_idempotency_key?: string | null
          void_reason?: string | null
          voided_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "lendings_account_owned"
            columns: ["account_id", "user_id"]
            isOneToOne: false
            referencedRelation: "account_balances"
            referencedColumns: ["account_id", "user_id"]
          },
          {
            foreignKeyName: "lendings_account_owned"
            columns: ["account_id", "user_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "lendings_lend_transaction_owned"
            columns: ["lend_transaction_id", "user_id"]
            isOneToOne: false
            referencedRelation: "transactions"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      liability_payments: {
        Row: {
          account_id: string
          created_at: string
          id: string
          idempotency_key: string
          interest_minor: number
          liability_account_id: string
          paid_on: string
          principal_minor: number
          replaces_id: string | null
          user_id: string
          void_idempotency_key: string | null
          void_reason: string | null
          voided_at: string | null
        }
        Insert: {
          account_id: string
          created_at?: string
          id?: string
          idempotency_key: string
          interest_minor?: number
          liability_account_id: string
          paid_on: string
          principal_minor?: number
          replaces_id?: string | null
          user_id?: string
          void_idempotency_key?: string | null
          void_reason?: string | null
          voided_at?: string | null
        }
        Update: {
          account_id?: string
          created_at?: string
          id?: string
          idempotency_key?: string
          interest_minor?: number
          liability_account_id?: string
          paid_on?: string
          principal_minor?: number
          replaces_id?: string | null
          user_id?: string
          void_idempotency_key?: string | null
          void_reason?: string | null
          voided_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "liability_payments_account_owned"
            columns: ["account_id", "user_id"]
            isOneToOne: false
            referencedRelation: "account_balances"
            referencedColumns: ["account_id", "user_id"]
          },
          {
            foreignKeyName: "liability_payments_account_owned"
            columns: ["account_id", "user_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "liability_payments_liability_owned"
            columns: ["liability_account_id", "user_id"]
            isOneToOne: false
            referencedRelation: "account_balances"
            referencedColumns: ["account_id", "user_id"]
          },
          {
            foreignKeyName: "liability_payments_liability_owned"
            columns: ["liability_account_id", "user_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "liability_payments_replaces_owned"
            columns: ["replaces_id", "user_id"]
            isOneToOne: false
            referencedRelation: "liability_payments"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      loan_revisions: {
        Row: {
          created_at: string
          id: string
          idempotency_key: string
          loan_id: string
          new_terms: Json
          old_terms: Json
          owed_after_minor: number
          owed_before_minor: number
          pending_after: number
          pending_before: number
          rebuilt: number
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          idempotency_key: string
          loan_id: string
          new_terms: Json
          old_terms: Json
          owed_after_minor: number
          owed_before_minor: number
          pending_after: number
          pending_before: number
          rebuilt: number
          user_id?: string
        }
        Update: {
          created_at?: string
          id?: string
          idempotency_key?: string
          loan_id?: string
          new_terms?: Json
          old_terms?: Json
          owed_after_minor?: number
          owed_before_minor?: number
          pending_after?: number
          pending_before?: number
          rebuilt?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "loan_revisions_loan_owned"
            columns: ["loan_id", "user_id"]
            isOneToOne: false
            referencedRelation: "loans"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      loans: {
        Row: {
          account_id: string
          archived_at: string | null
          capitalised_minor: number
          card_id: string | null
          created_at: string
          currency: string
          disbursed_minor: number
          emi_estimate_minor: number
          emi_minor: number
          first_due_date: string
          id: string
          idempotency_key: string
          instalment_months: number
          lender: string
          loan_type: string
          moratorium_interest: string | null
          moratorium_months: number
          nickname: string | null
          opening_outstanding_minor: number
          rate_bps: number
          rate_kind: string
          sanctioned_minor: number
          start_mode: string
          tenure_months: number
          tracking_started_on: string
          type_other: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          account_id: string
          archived_at?: string | null
          capitalised_minor?: number
          card_id?: string | null
          created_at?: string
          currency: string
          disbursed_minor: number
          emi_estimate_minor: number
          emi_minor: number
          first_due_date: string
          id?: string
          idempotency_key: string
          instalment_months: number
          lender: string
          loan_type: string
          moratorium_interest?: string | null
          moratorium_months?: number
          nickname?: string | null
          opening_outstanding_minor: number
          rate_bps: number
          rate_kind?: string
          sanctioned_minor: number
          start_mode: string
          tenure_months: number
          tracking_started_on: string
          type_other?: string | null
          updated_at?: string
          user_id?: string
        }
        Update: {
          account_id?: string
          archived_at?: string | null
          capitalised_minor?: number
          card_id?: string | null
          created_at?: string
          currency?: string
          disbursed_minor?: number
          emi_estimate_minor?: number
          emi_minor?: number
          first_due_date?: string
          id?: string
          idempotency_key?: string
          instalment_months?: number
          lender?: string
          loan_type?: string
          moratorium_interest?: string | null
          moratorium_months?: number
          nickname?: string | null
          opening_outstanding_minor?: number
          rate_bps?: number
          rate_kind?: string
          sanctioned_minor?: number
          start_mode?: string
          tenure_months?: number
          tracking_started_on?: string
          type_other?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "loans_account_owned"
            columns: ["account_id", "user_id"]
            isOneToOne: false
            referencedRelation: "account_balances"
            referencedColumns: ["account_id", "user_id"]
          },
          {
            foreignKeyName: "loans_account_owned"
            columns: ["account_id", "user_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "loans_card_owned"
            columns: ["card_id", "user_id"]
            isOneToOne: false
            referencedRelation: "credit_cards"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      price_refresh_runs: {
        Row: {
          error: string | null
          finished_at: string
          id: string
          price_date: string | null
          rows_loaded: number
          rows_seen: number
          rows_skipped: number
          skip_reasons: Json
          source: string
          started_at: string
          status: string
        }
        Insert: {
          error?: string | null
          finished_at: string
          id?: string
          price_date?: string | null
          rows_loaded?: number
          rows_seen?: number
          rows_skipped?: number
          skip_reasons?: Json
          source: string
          started_at: string
          status: string
        }
        Update: {
          error?: string | null
          finished_at?: string
          id?: string
          price_date?: string | null
          rows_loaded?: number
          rows_seen?: number
          rows_skipped?: number
          skip_reasons?: Json
          source?: string
          started_at?: string
          status?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          avatar_url: string | null
          country: string
          created_at: string
          currency: string
          display_name: string | null
          getting_started_dismissed_at: string | null
          id: string
          import_payees_ok_at: string | null
          phone: string | null
          roma_descriptions_ok_at: string | null
          roma_enabled: boolean
          time_zone: string
          updated_at: string
          welcome_finished_at: string | null
          welcome_hidden_at: string | null
        }
        Insert: {
          avatar_url?: string | null
          country?: string
          created_at?: string
          currency?: string
          display_name?: string | null
          getting_started_dismissed_at?: string | null
          id: string
          import_payees_ok_at?: string | null
          phone?: string | null
          roma_descriptions_ok_at?: string | null
          roma_enabled?: boolean
          time_zone?: string
          updated_at?: string
          welcome_finished_at?: string | null
          welcome_hidden_at?: string | null
        }
        Update: {
          avatar_url?: string | null
          country?: string
          created_at?: string
          currency?: string
          display_name?: string | null
          getting_started_dismissed_at?: string | null
          id?: string
          import_payees_ok_at?: string | null
          phone?: string | null
          roma_descriptions_ok_at?: string | null
          roma_enabled?: boolean
          time_zone?: string
          updated_at?: string
          welcome_finished_at?: string | null
          welcome_hidden_at?: string | null
        }
        Relationships: []
      }
      recurring_rules: {
        Row: {
          account_id: string
          amount_minor: number
          archived_at: string | null
          category_id: string | null
          counter_account_id: string | null
          created_at: string
          currency: string
          end_date: string | null
          frequency: string
          id: string
          idempotency_key: string
          note: string | null
          payment_mode: string | null
          start_date: string
          type: string
          updated_at: string
          user_id: string
        }
        Insert: {
          account_id: string
          amount_minor: number
          archived_at?: string | null
          category_id?: string | null
          counter_account_id?: string | null
          created_at?: string
          currency: string
          end_date?: string | null
          frequency: string
          id?: string
          idempotency_key: string
          note?: string | null
          payment_mode?: string | null
          start_date: string
          type: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          account_id?: string
          amount_minor?: number
          archived_at?: string | null
          category_id?: string | null
          counter_account_id?: string | null
          created_at?: string
          currency?: string
          end_date?: string | null
          frequency?: string
          id?: string
          idempotency_key?: string
          note?: string | null
          payment_mode?: string | null
          start_date?: string
          type?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "recurring_rules_account_owned"
            columns: ["account_id", "user_id"]
            isOneToOne: false
            referencedRelation: "account_balances"
            referencedColumns: ["account_id", "user_id"]
          },
          {
            foreignKeyName: "recurring_rules_account_owned"
            columns: ["account_id", "user_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "recurring_rules_category_owned"
            columns: ["category_id", "user_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "recurring_rules_counter_account_owned"
            columns: ["counter_account_id", "user_id"]
            isOneToOne: false
            referencedRelation: "account_balances"
            referencedColumns: ["account_id", "user_id"]
          },
          {
            foreignKeyName: "recurring_rules_counter_account_owned"
            columns: ["counter_account_id", "user_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      recurring_skips: {
        Row: {
          created_at: string
          id: string
          idempotency_key: string
          occurrence_date: string
          reason: string | null
          rule_id: string
          undone_at: string | null
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          idempotency_key: string
          occurrence_date: string
          reason?: string | null
          rule_id: string
          undone_at?: string | null
          user_id?: string
        }
        Update: {
          created_at?: string
          id?: string
          idempotency_key?: string
          occurrence_date?: string
          reason?: string | null
          rule_id?: string
          undone_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "recurring_skips_rule_owned"
            columns: ["rule_id", "user_id"]
            isOneToOne: false
            referencedRelation: "recurring_rule_progress"
            referencedColumns: ["rule_id", "user_id"]
          },
          {
            foreignKeyName: "recurring_skips_rule_owned"
            columns: ["rule_id", "user_id"]
            isOneToOne: false
            referencedRelation: "recurring_rules"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      roma_feedback: {
        Row: {
          comment: string | null
          created_at: string
          id: string
          message_id: string | null
          rating: string
          reason: string | null
          shared: boolean
          shared_snapshot: Json | null
          updated_at: string
          user_id: string
        }
        Insert: {
          comment?: string | null
          created_at?: string
          id?: string
          message_id?: string | null
          rating: string
          reason?: string | null
          shared?: boolean
          shared_snapshot?: Json | null
          updated_at?: string
          user_id?: string
        }
        Update: {
          comment?: string | null
          created_at?: string
          id?: string
          message_id?: string | null
          rating?: string
          reason?: string | null
          shared?: boolean
          shared_snapshot?: Json | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "roma_feedback_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "ai_messages"
            referencedColumns: ["id"]
          },
        ]
      }
      roma_search_usage: {
        Row: {
          created_at: string
          credits: number | null
          ended_at: string | null
          id: string
          provider: string
          request_id: string
          reserved_credits: number
          status: string
          user_id: string | null
        }
        Insert: {
          created_at?: string
          credits?: number | null
          ended_at?: string | null
          id?: string
          provider: string
          request_id: string
          reserved_credits: number
          status?: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          credits?: number | null
          ended_at?: string | null
          id?: string
          provider?: string
          request_id?: string
          reserved_credits?: number
          status?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "roma_search_usage_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: true
            referencedRelation: "roma_usage"
            referencedColumns: ["id"]
          },
        ]
      }
      roma_settings: {
        Row: {
          enabled: boolean
          id: boolean
          import_enabled: boolean
          import_user_daily_calls: number
          monthly_budget_usd: number
          reserve_usd: number
          search_enabled: boolean
          search_monthly_credits: number
          search_plan_reserve_credits: number
          search_reserve_credits: number
          search_user_daily_credits: number
          updated_at: string
          user_daily_requests: number
          user_monthly_budget_usd: number
        }
        Insert: {
          enabled?: boolean
          id?: boolean
          import_enabled?: boolean
          import_user_daily_calls?: number
          monthly_budget_usd?: number
          reserve_usd?: number
          search_enabled?: boolean
          search_monthly_credits?: number
          search_plan_reserve_credits?: number
          search_reserve_credits?: number
          search_user_daily_credits?: number
          updated_at?: string
          user_daily_requests?: number
          user_monthly_budget_usd?: number
        }
        Update: {
          enabled?: boolean
          id?: boolean
          import_enabled?: boolean
          import_user_daily_calls?: number
          monthly_budget_usd?: number
          reserve_usd?: number
          search_enabled?: boolean
          search_monthly_credits?: number
          search_plan_reserve_credits?: number
          search_reserve_credits?: number
          search_user_daily_credits?: number
          updated_at?: string
          user_daily_requests?: number
          user_monthly_budget_usd?: number
        }
        Relationships: []
      }
      roma_usage: {
        Row: {
          cost_usd: number | null
          created_at: string
          ended_at: string | null
          id: string
          input_tokens: number | null
          knowledge_embeds: number
          model: string
          outcome: string | null
          output_tokens: number | null
          provider: string
          reserved_usd: number
          status: string
          user_id: string | null
        }
        Insert: {
          cost_usd?: number | null
          created_at?: string
          ended_at?: string | null
          id?: string
          input_tokens?: number | null
          knowledge_embeds?: number
          model: string
          outcome?: string | null
          output_tokens?: number | null
          provider: string
          reserved_usd: number
          status?: string
          user_id?: string | null
        }
        Update: {
          cost_usd?: number | null
          created_at?: string
          ended_at?: string | null
          id?: string
          input_tokens?: number | null
          knowledge_embeds?: number
          model?: string
          outcome?: string | null
          output_tokens?: number | null
          provider?: string
          reserved_usd?: number
          status?: string
          user_id?: string | null
        }
        Relationships: []
      }
      spend_limits: {
        Row: {
          amount_minor: number
          created_at: string
          currency: string
          period: string
          period_days: number | null
          starts_on: string
          updated_at: string
          user_id: string
        }
        Insert: {
          amount_minor: number
          created_at?: string
          currency: string
          period: string
          period_days?: number | null
          starts_on: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          amount_minor?: number
          created_at?: string
          currency?: string
          period?: string
          period_days?: number | null
          starts_on?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      statutory_dues: {
        Row: {
          amount_minor: number
          archived_at: string | null
          created_at: string
          currency: string
          description: string | null
          due_date: string
          due_type: string
          id: string
          idempotency_key: string
          issued_city: string | null
          issued_state: string | null
          pay_from_account_id: string | null
          updated_at: string
          user_id: string
          vehicle_kind: string | null
        }
        Insert: {
          amount_minor: number
          archived_at?: string | null
          created_at?: string
          currency: string
          description?: string | null
          due_date: string
          due_type: string
          id?: string
          idempotency_key: string
          issued_city?: string | null
          issued_state?: string | null
          pay_from_account_id?: string | null
          updated_at?: string
          user_id?: string
          vehicle_kind?: string | null
        }
        Update: {
          amount_minor?: number
          archived_at?: string | null
          created_at?: string
          currency?: string
          description?: string | null
          due_date?: string
          due_type?: string
          id?: string
          idempotency_key?: string
          issued_city?: string | null
          issued_state?: string | null
          pay_from_account_id?: string | null
          updated_at?: string
          user_id?: string
          vehicle_kind?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "statutory_dues_pay_from_owned"
            columns: ["pay_from_account_id", "user_id"]
            isOneToOne: false
            referencedRelation: "account_balances"
            referencedColumns: ["account_id", "user_id"]
          },
          {
            foreignKeyName: "statutory_dues_pay_from_owned"
            columns: ["pay_from_account_id", "user_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      transactions: {
        Row: {
          account_id: string
          amount_minor: number
          category_id: string | null
          counter_account_id: string | null
          created_at: string
          currency: string
          due_payment_id: string | null
          id: string
          idempotency_key: string
          liability_payment_id: string | null
          note: string | null
          occurred_on: string
          occurrence_date: string | null
          payment_mode: string | null
          recurring_rule_id: string | null
          refund_of_id: string | null
          replaces_id: string | null
          type: string
          user_id: string
          void_idempotency_key: string | null
          void_reason: string | null
          voided_at: string | null
        }
        Insert: {
          account_id: string
          amount_minor: number
          category_id?: string | null
          counter_account_id?: string | null
          created_at?: string
          currency: string
          due_payment_id?: string | null
          id?: string
          idempotency_key: string
          liability_payment_id?: string | null
          note?: string | null
          occurred_on: string
          occurrence_date?: string | null
          payment_mode?: string | null
          recurring_rule_id?: string | null
          refund_of_id?: string | null
          replaces_id?: string | null
          type: string
          user_id?: string
          void_idempotency_key?: string | null
          void_reason?: string | null
          voided_at?: string | null
        }
        Update: {
          account_id?: string
          amount_minor?: number
          category_id?: string | null
          counter_account_id?: string | null
          created_at?: string
          currency?: string
          due_payment_id?: string | null
          id?: string
          idempotency_key?: string
          liability_payment_id?: string | null
          note?: string | null
          occurred_on?: string
          occurrence_date?: string | null
          payment_mode?: string | null
          recurring_rule_id?: string | null
          refund_of_id?: string | null
          replaces_id?: string | null
          type?: string
          user_id?: string
          void_idempotency_key?: string | null
          void_reason?: string | null
          voided_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "transactions_account_owned"
            columns: ["account_id", "user_id"]
            isOneToOne: false
            referencedRelation: "account_balances"
            referencedColumns: ["account_id", "user_id"]
          },
          {
            foreignKeyName: "transactions_account_owned"
            columns: ["account_id", "user_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "transactions_category_owned"
            columns: ["category_id", "user_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "transactions_counter_account_owned"
            columns: ["counter_account_id", "user_id"]
            isOneToOne: false
            referencedRelation: "account_balances"
            referencedColumns: ["account_id", "user_id"]
          },
          {
            foreignKeyName: "transactions_counter_account_owned"
            columns: ["counter_account_id", "user_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "transactions_due_payment_owned"
            columns: ["due_payment_id", "user_id"]
            isOneToOne: false
            referencedRelation: "due_payments"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "transactions_liability_payment_owned"
            columns: ["liability_payment_id", "user_id"]
            isOneToOne: false
            referencedRelation: "liability_payments"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "transactions_recurring_rule_owned"
            columns: ["recurring_rule_id", "user_id"]
            isOneToOne: false
            referencedRelation: "recurring_rule_progress"
            referencedColumns: ["rule_id", "user_id"]
          },
          {
            foreignKeyName: "transactions_recurring_rule_owned"
            columns: ["recurring_rule_id", "user_id"]
            isOneToOne: false
            referencedRelation: "recurring_rules"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "transactions_refund_of_owned"
            columns: ["refund_of_id", "user_id"]
            isOneToOne: false
            referencedRelation: "transactions"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "transactions_replaces_owned"
            columns: ["replaces_id", "user_id"]
            isOneToOne: false
            referencedRelation: "transactions"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      upi_account_matches: {
        Row: {
          account_id: string | null
          app: string
          bank_label: string
          created_at: string
          id: string
          kind: string
          last_digits: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          account_id?: string | null
          app: string
          bank_label?: string
          created_at?: string
          id?: string
          kind?: string
          last_digits?: string | null
          updated_at?: string
          user_id?: string
        }
        Update: {
          account_id?: string | null
          app?: string
          bank_label?: string
          created_at?: string
          id?: string
          kind?: string
          last_digits?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "upi_account_matches_account_owned"
            columns: ["account_id", "user_id"]
            isOneToOne: false
            referencedRelation: "account_balances"
            referencedColumns: ["account_id", "user_id"]
          },
          {
            foreignKeyName: "upi_account_matches_account_owned"
            columns: ["account_id", "user_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      upi_imports: {
        Row: {
          created_at: string
          id: string
          saved_count: number
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          saved_count: number
          user_id?: string
        }
        Update: {
          created_at?: string
          id?: string
          saved_count?: number
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      account_balances: {
        Row: {
          account_id: string | null
          inflow_minor: number | null
          last_activity_at: string | null
          outflow_minor: number | null
          user_id: string | null
        }
        Relationships: []
      }
      borrowing_due_progress: {
        Row: {
          borrowing_id: string | null
          due_item_id: string | null
          remaining_interest_minor: number | null
          remaining_minor: number | null
          remaining_principal_minor: number | null
          seq: number | null
          user_id: string | null
        }
        Relationships: [
          {
            foreignKeyName: "due_items_borrowing_owned"
            columns: ["borrowing_id", "user_id"]
            isOneToOne: false
            referencedRelation: "borrowings"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      card_bill_progress: {
        Row: {
          card_id: string | null
          due_item_id: string | null
          paid_minor: number | null
          user_id: string | null
        }
        Relationships: []
      }
      lending_progress: {
        Row: {
          account_id: string | null
          created_at: string | null
          currency: string | null
          expected_on: string | null
          from_account_id: string | null
          last_received_on: string | null
          lending_id: string | null
          lent_minor: number | null
          lent_on: string | null
          note: string | null
          owed_minor: number | null
          person: string | null
          received_count: number | null
          received_minor: number | null
          status: string | null
          user_id: string | null
          written_off_minor: number | null
          written_off_on: string | null
        }
        Relationships: [
          {
            foreignKeyName: "lendings_account_owned"
            columns: ["account_id", "user_id"]
            isOneToOne: false
            referencedRelation: "account_balances"
            referencedColumns: ["account_id", "user_id"]
          },
          {
            foreignKeyName: "lendings_account_owned"
            columns: ["account_id", "user_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      recurring_rule_progress: {
        Row: {
          last_posted_on: string | null
          last_skipped_on: string | null
          rule_id: string | null
          user_id: string | null
        }
        Insert: {
          last_posted_on?: never
          last_skipped_on?: never
          rule_id?: string | null
          user_id?: string | null
        }
        Update: {
          last_posted_on?: never
          last_skipped_on?: never
          rule_id?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      statutory_due_progress: {
        Row: {
          due_item_id: string | null
          left_minor: number | null
          paid_minor: number | null
          statutory_due_id: string | null
          user_id: string | null
        }
        Insert: {
          due_item_id?: string | null
          left_minor?: never
          paid_minor?: never
          statutory_due_id?: string | null
          user_id?: string | null
        }
        Update: {
          due_item_id?: string | null
          left_minor?: never
          paid_minor?: never
          statutory_due_id?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "due_items_statutory_owned"
            columns: ["statutory_due_id", "user_id"]
            isOneToOne: false
            referencedRelation: "statutory_dues"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
    }
    Functions: {
      account_balance_check: {
        Args: { p_account_id: string; p_day: string }
        Returns: number[]
      }
      account_balances_at: {
        Args: { p_dates: string[] }
        Returns: {
          account_id: string
          as_of: string
          balance_minor: number
        }[]
      }
      admin_engagement: { Args: { p_days: number }; Returns: Json }
      admin_errors: { Args: { p_days: number }; Returns: Json }
      admin_feedback_summary: { Args: { p_days: number }; Returns: Json }
      admin_feedback_list: {
        Args: {
          p_before?: string
          p_days: number
          p_kind?: string
          p_limit?: number
          p_status?: string
        }
        Returns: {
          app_version: string
          created_at: string
          email: string
          id: string
          kind: string
          message: string
          platform: string
          rating: number
          status: string
        }[]
      }
      admin_gate: { Args: never; Returns: string }
      admin_overview: { Args: { p_days: number }; Returns: Json }
      admin_roma_quality: { Args: { p_days: number }; Returns: Json }
      admin_roma_shared: {
        Args: { p_limit?: number }
        Returns: {
          answer: string
          comment: string
          id: string
          question: string
          reason: string
          shared_at: string
        }[]
      }
      admin_signals: { Args: { p_days: number }; Returns: Json }
      admin_set_feedback_status: {
        Args: { p_id: string; p_status: string }
        Returns: undefined
      }
      admin_users: { Args: { p_days: number }; Returns: Json }
      backfill_default_expense_categories: { Args: never; Returns: number }
      backfill_default_income_sources: { Args: never; Returns: number }
      backfill_missing_profiles: { Args: never; Returns: number }
      borrowing_check_plan: {
        Args: {
          p_amount_to_return_minor: number
          p_borrowed_minor: number
          p_currency: string
          p_instalment_count: number
          p_pay_from_account_id: string
          p_return_on: string
          p_return_plan: string
          p_user_id: string
        }
        Returns: undefined
      }
      borrowing_insert_due: {
        Args: { p_borrowing_id: string }
        Returns: undefined
      }
      borrowing_schedule: {
        Args: {
          p_extra_minor: number
          p_instalment_count: number
          p_return_on: string
          p_return_plan: string
          p_total_minor: number
        }
        Returns: {
          amount_minor: number
          due_date: string
          interest_minor: number
          seq: number
        }[]
      }
      borrowing_sync_due: {
        Args: { p_borrowing_id: string }
        Returns: undefined
      }
      card_account_name: {
        Args: {
          p_issuer: string
          p_nickname: string
          p_product: string
          p_product_other: boolean
        }
        Returns: string
      }
      card_bill_paid: { Args: { p_due_item_id: string }; Returns: number }
      card_cycle_date: {
        Args: { p_day: number; p_month: string }
        Returns: string
      }
      card_due_date: {
        Args: { p_due_day: number; p_statement_date: string }
        Returns: string
      }
      card_sync_due: { Args: { p_card_id: string }; Returns: undefined }
      confirm_recurring_occurrence: {
        Args: {
          p_account_id: string
          p_amount_minor: number
          p_counter_account_id?: string
          p_idempotency_key: string
          p_note?: string
          p_occurred_on: string
          p_occurrence_date: string
          p_payment_mode?: string
          p_rule_id: string
        }
        Returns: {
          account_id: string
          amount_minor: number
          category_id: string | null
          counter_account_id: string | null
          created_at: string
          currency: string
          due_payment_id: string | null
          id: string
          idempotency_key: string
          liability_payment_id: string | null
          note: string | null
          occurred_on: string
          occurrence_date: string | null
          payment_mode: string | null
          recurring_rule_id: string | null
          refund_of_id: string | null
          replaces_id: string | null
          type: string
          user_id: string
          void_idempotency_key: string | null
          void_reason: string | null
          voided_at: string | null
        }
        SetofOptions: {
          from: "*"
          to: "transactions"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      create_borrowing: {
        Args: {
          p_amount_minor: number
          p_amount_to_return_minor?: number
          p_idempotency_key: string
          p_instalment_count?: number
          p_lender: string
          p_pay_from_account_id?: string
          p_reason?: string
          p_received_account_id?: string
          p_received_on?: string
          p_relationship: string
          p_return_on?: string
          p_return_plan?: string
        }
        Returns: {
          account_id: string
          amount_to_return_minor: number
          archived_at: string | null
          borrowed_minor: number
          created_at: string
          currency: string
          id: string
          idempotency_key: string
          instalment_count: number | null
          lender: string
          reason: string | null
          receipt_transaction_id: string | null
          received_on: string | null
          relationship: string | null
          repay_from_account_id: string | null
          return_on: string | null
          return_plan: string | null
          updated_at: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "borrowings"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      create_card: {
        Args: {
          p_due_day: number
          p_idempotency_key: string
          p_issuer: string
          p_limit_minor: number
          p_nickname?: string
          p_opening_owed_minor?: number
          p_product?: string
          p_product_other?: boolean
          p_statement_day: number
        }
        Returns: {
          account_id: string
          archived_at: string | null
          created_at: string
          currency: string
          due_day: number
          id: string
          idempotency_key: string
          issuer: string
          limit_minor: number
          nickname: string | null
          opening_owed_minor: number
          product: string | null
          product_other: boolean
          statement_day: number
          tracking_started_on: string
          updated_at: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "credit_cards"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      create_loan: {
        Args: {
          p_before_tracking_on?: string
          p_capitalised_minor?: number
          p_disbursed_minor: number
          p_emi_estimate_minor: number
          p_emi_minor: number
          p_first_due_date: string
          p_idempotency_key: string
          p_instalment_months: number
          p_lender: string
          p_loan_type: string
          p_moratorium_interest?: string
          p_moratorium_interest_minor?: number
          p_moratorium_months?: number
          p_nickname?: string
          p_outstanding_minor: number
          p_rate_bps: number
          p_rate_kind: string
          p_sanctioned_minor: number
          p_start_mode: string
          p_tenure_months: number
          p_type_other?: string
        }
        Returns: {
          account_id: string
          archived_at: string | null
          capitalised_minor: number
          card_id: string | null
          created_at: string
          currency: string
          disbursed_minor: number
          emi_estimate_minor: number
          emi_minor: number
          first_due_date: string
          id: string
          idempotency_key: string
          instalment_months: number
          lender: string
          loan_type: string
          moratorium_interest: string | null
          moratorium_months: number
          nickname: string | null
          opening_outstanding_minor: number
          rate_bps: number
          rate_kind: string
          sanctioned_minor: number
          start_mode: string
          tenure_months: number
          tracking_started_on: string
          type_other: string | null
          updated_at: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "loans"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      create_recurring_rule: {
        Args: {
          p_account_id: string
          p_amount_minor: number
          p_category_id?: string
          p_counter_account_id?: string
          p_end_date?: string
          p_frequency: string
          p_idempotency_key: string
          p_note?: string
          p_payment_mode?: string
          p_start_date: string
          p_type: string
        }
        Returns: {
          account_id: string
          amount_minor: number
          archived_at: string | null
          category_id: string | null
          counter_account_id: string | null
          created_at: string
          currency: string
          end_date: string | null
          frequency: string
          id: string
          idempotency_key: string
          note: string | null
          payment_mode: string | null
          start_date: string
          type: string
          updated_at: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "recurring_rules"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      create_statutory_due: {
        Args: {
          p_amount_minor: number
          p_description?: string
          p_due_date: string
          p_due_type: string
          p_idempotency_key: string
          p_issued_city?: string
          p_issued_state?: string
          p_pay_from_account_id?: string
          p_vehicle_kind?: string
        }
        Returns: {
          amount_minor: number
          archived_at: string | null
          created_at: string
          currency: string
          description: string | null
          due_date: string
          due_type: string
          id: string
          idempotency_key: string
          issued_city: string | null
          issued_state: string | null
          pay_from_account_id: string | null
          updated_at: string
          user_id: string
          vehicle_kind: string | null
        }
        SetofOptions: {
          from: "*"
          to: "statutory_dues"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      dashboard_breakdown: {
        Args: { p_from: string; p_to: string }
        Returns: {
          bucket_start: string
          category_id: string
          currency: string
          entry_count: number
          expense_minor: number
          income_minor: number
          kind: string
        }[]
      }
      delete_borrowing: { Args: { p_borrowing_id: string }; Returns: undefined }
      delete_card: { Args: { p_card_id: string }; Returns: undefined }
      delete_card_statement: {
        Args: { p_statement_id: string }
        Returns: undefined
      }
      delete_my_account: { Args: { p_confirm: string }; Returns: undefined }
      delete_investment_purchase: { Args: { p_id: string }; Returns: undefined }
      delete_investment_sale: { Args: { p_id: string }; Returns: undefined }
      delete_loan: { Args: { p_loan_id: string }; Returns: undefined }
      delete_statutory_due: {
        Args: { p_statutory_due_id: string }
        Returns: undefined
      }
      edit_due_payment: {
        Args: {
          p_account_id: string
          p_allow_shortfall?: boolean
          p_fees_minor: number
          p_idempotency_key: string
          p_interest_minor: number
          p_paid_on: string
          p_payment_id: string
          p_principal_minor: number
        }
        Returns: {
          account_id: string
          allows_parts: boolean
          capitalised_minor: number
          created_at: string
          due_item_id: string
          fees_minor: number
          id: string
          idempotency_key: string
          interest_minor: number
          paid_on: string
          principal_minor: number
          replaces_id: string | null
          user_id: string
          void_idempotency_key: string | null
          void_reason: string | null
          voided_at: string | null
        }
        SetofOptions: {
          from: "*"
          to: "due_payments"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      edit_lending_money: {
        Args: {
          p_allow_shortfall?: boolean
          p_amount_minor: number
          p_from_account_id: string
          p_idempotency_key: string
          p_lending_id: string
          p_lent_on: string
        }
        Returns: {
          account_id: string
          created_at: string
          currency: string
          expected_on: string | null
          id: string
          idempotency_key: string
          lend_transaction_id: string
          note: string | null
          person: string
          updated_at: string
          user_id: string
          void_idempotency_key: string | null
          void_reason: string | null
          voided_at: string | null
        }
        SetofOptions: {
          from: "*"
          to: "lendings"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      edit_lent_receipt: {
        Args: {
          p_account_id: string
          p_amount_minor: number
          p_event_id: string
          p_idempotency_key: string
          p_received_on: string
        }
        Returns: {
          created_at: string
          id: string
          idempotency_key: string
          kind: string
          lending_id: string
          transaction_id: string
          user_id: string
          void_idempotency_key: string | null
          void_reason: string | null
          voided_at: string | null
        }
        SetofOptions: {
          from: "*"
          to: "lending_events"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      edit_liability_payment: {
        Args: {
          p_account_id: string
          p_allow_shortfall?: boolean
          p_idempotency_key: string
          p_interest_minor?: number
          p_paid_on: string
          p_payment_id: string
          p_principal_minor: number
        }
        Returns: {
          account_id: string
          created_at: string
          id: string
          idempotency_key: string
          interest_minor: number
          liability_account_id: string
          paid_on: string
          principal_minor: number
          replaces_id: string | null
          user_id: string
          void_idempotency_key: string | null
          void_reason: string | null
          voided_at: string | null
        }
        SetofOptions: {
          from: "*"
          to: "liability_payments"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      edit_transaction: {
        Args: {
          p_account_id: string
          p_amount_minor: number
          p_category_id?: string
          p_counter_account_id?: string
          p_idempotency_key: string
          p_note?: string
          p_occurred_on: string
          p_payment_mode?: string
          p_transaction_id: string
        }
        Returns: {
          account_id: string
          amount_minor: number
          category_id: string | null
          counter_account_id: string | null
          created_at: string
          currency: string
          due_payment_id: string | null
          id: string
          idempotency_key: string
          liability_payment_id: string | null
          note: string | null
          occurred_on: string
          occurrence_date: string | null
          payment_mode: string | null
          recurring_rule_id: string | null
          refund_of_id: string | null
          replaces_id: string | null
          type: string
          user_id: string
          void_idempotency_key: string | null
          void_reason: string | null
          voided_at: string | null
        }
        SetofOptions: {
          from: "*"
          to: "transactions"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      ensure_default_expense_categories: {
        Args: { p_user_id: string }
        Returns: number
      }
      ensure_default_income_sources: {
        Args: { p_user_id: string }
        Returns: number
      }
      ensure_my_expense_categories: { Args: never; Returns: number }
      ensure_my_income_sources: { Args: never; Returns: number }
      enter_card_statement: {
        Args: {
          p_card_id: string
          p_difference_category_id?: string
          p_due_date?: string
          p_emi_included_minor?: number
          p_idempotency_key: string
          p_minimum_minor?: number
          p_statement_date: string
          p_total_minor: number
        }
        Returns: {
          card_id: string
          created_at: string
          difference_minor: number
          difference_transaction_id: string | null
          due_date: string
          emi_included_minor: number
          id: string
          idempotency_key: string
          minimum_minor: number
          owed_at_statement_minor: number | null
          statement_date: string
          total_minor: number
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "card_statements"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      getting_started_status: {
        Args: never
        Returns: {
          has_account: boolean
          has_asked_roma: boolean
          has_expense: boolean
          has_import: boolean
        }[]
      }
      has_digit: {
        Args: { p_min_run?: number; p_text: string }
        Returns: boolean
      }
      home_summary: { Args: never; Returns: Json }
      import_categories_begin: {
        Args: { p_model: string; p_provider: string }
        Returns: {
          outcome: string
          request_id: string
        }[]
      }
      import_categories_release: {
        Args: { p_request_id: string }
        Returns: boolean
      }
      import_categories_settle: {
        Args: {
          p_cost_usd: number
          p_input_tokens: number
          p_output_tokens: number
          p_request_id: string
        }
        Returns: boolean
      }
      import_counted_usd: {
        Args: {
          p_row: Database["public"]["Tables"]["import_category_usage"]["Row"]
        }
        Returns: number
      }
      is_liability_kind: { Args: { p_kind: string }; Returns: boolean }
      lend_money: {
        Args: {
          p_allow_shortfall?: boolean
          p_amount_minor: number
          p_expected_on?: string
          p_from_account_id: string
          p_idempotency_key: string
          p_lent_on: string
          p_note?: string
          p_person: string
        }
        Returns: {
          account_id: string
          created_at: string
          currency: string
          expected_on: string | null
          id: string
          idempotency_key: string
          lend_transaction_id: string
          note: string | null
          person: string
          updated_at: string
          user_id: string
          void_idempotency_key: string | null
          void_reason: string | null
          voided_at: string | null
        }
        SetofOptions: {
          from: "*"
          to: "lendings"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      liability_owed: {
        Args: { p_account_id: string; p_as_of?: string }
        Returns: number
      }
      link_card_emi: {
        Args: { p_card_id?: string; p_loan_id: string }
        Returns: {
          account_id: string
          archived_at: string | null
          capitalised_minor: number
          card_id: string | null
          created_at: string
          currency: string
          disbursed_minor: number
          emi_estimate_minor: number
          emi_minor: number
          first_due_date: string
          id: string
          idempotency_key: string
          instalment_months: number
          lender: string
          loan_type: string
          moratorium_interest: string | null
          moratorium_months: number
          nickname: string | null
          opening_outstanding_minor: number
          rate_bps: number
          rate_kind: string
          sanctioned_minor: number
          start_mode: string
          tenure_months: number
          tracking_started_on: string
          type_other: string | null
          updated_at: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "loans"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      list_transactions: {
        Args: {
          p_account_id?: string
          p_after_created_at?: string
          p_after_id?: string
          p_after_occurred_on?: string
          p_amount_minor?: number
          p_category_id?: string
          p_from: string
          p_include_voided?: boolean
          p_limit?: number
          p_query?: string
          p_to: string
          p_type?: string
        }
        Returns: {
          account_id: string
          amount_minor: number
          category_id: string | null
          counter_account_id: string | null
          created_at: string
          currency: string
          due_payment_id: string | null
          id: string
          idempotency_key: string
          liability_payment_id: string | null
          note: string | null
          occurred_on: string
          occurrence_date: string | null
          payment_mode: string | null
          recurring_rule_id: string | null
          refund_of_id: string | null
          replaces_id: string | null
          type: string
          user_id: string
          void_idempotency_key: string | null
          void_reason: string | null
          voided_at: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "transactions"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      loan_category_id: { Args: { p_key: string }; Returns: string }
      loan_delete_instalments: {
        Args: { p_after_seq?: number; p_loan_id: string }
        Returns: number
      }
      loan_due_date: {
        Args: { p_first_due: string; p_seq: number }
        Returns: string
      }
      loan_terms:
        | {
            Args: {
              p_before_tracking_on: string
              p_loan: Database["public"]["Tables"]["loans"]["Row"]
              p_moratorium_interest_minor: number
            }
            Returns: Json
          }
        | { Args: { p_loan_id: string }; Returns: Json }
      log_client_error: {
        Args: {
          p_app_version: string
          p_error_code: string
          p_platform: string
          p_screen: string
        }
        Returns: boolean
      }
      match_knowledge_chunks: {
        Args: { p_count: number; p_embedding: string; p_min_similarity: number }
        Returns: {
          based_on_publisher: string
          chunk_id: string
          content: string
          content_kind: string
          document_slug: string
          financial_year: string
          link_permission_pending: boolean
          published_on: string
          publisher: string
          read_more_url: string
          similarity: number
          source_url: string
          title: string
          verified_on: string
        }[]
      }
      model_spend_since: {
        Args: { p_since: string; p_user: string }
        Returns: number
      }
      move_account_opening: {
        Args: { p_account_id: string; p_entries: Json; p_request_key: string }
        Returns: {
          account_id: string
          created_at: string
          entries_added: number
          entries_counted: number
          id: string
          new_opening_date: string
          new_opening_minor: number
          old_opening_date: string
          old_opening_minor: number
          request_key: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "account_opening_moves"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      note_app_open: {
        Args: {
          p_app_lock_on?: boolean
          p_app_version: string
          p_platform: string
          p_reminders_on?: boolean
        }
        Returns: undefined
      }
      note_welcome_finished: { Args: never; Returns: undefined }
      pay_card: {
        Args: {
          p_account_id: string
          p_allow_shortfall?: boolean
          p_amount_minor: number
          p_card_id: string
          p_idempotency_key: string
          p_paid_on: string
        }
        Returns: {
          account_id: string
          created_at: string
          id: string
          idempotency_key: string
          interest_minor: number
          liability_account_id: string
          paid_on: string
          principal_minor: number
          replaces_id: string | null
          user_id: string
          void_idempotency_key: string | null
          void_reason: string | null
          voided_at: string | null
        }
        SetofOptions: {
          from: "*"
          to: "liability_payments"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      pay_due_item: {
        Args: {
          p_account_id: string
          p_allow_shortfall?: boolean
          p_due_item_id: string
          p_fees_minor: number
          p_idempotency_key: string
          p_interest_minor: number
          p_paid_on: string
          p_principal_minor: number
          p_replaces_id?: string
        }
        Returns: {
          account_id: string
          allows_parts: boolean
          capitalised_minor: number
          created_at: string
          due_item_id: string
          fees_minor: number
          id: string
          idempotency_key: string
          interest_minor: number
          paid_on: string
          principal_minor: number
          replaces_id: string | null
          user_id: string
          void_idempotency_key: string | null
          void_reason: string | null
          voided_at: string | null
        }
        SetofOptions: {
          from: "*"
          to: "due_payments"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      payee_key: { Args: { p_name: string }; Returns: string }
      payee_last_categories: {
        Args: { p_names: string[] }
        Returns: {
          category_id: string
          payee: string
        }[]
      }
      post_liability_payment: {
        Args: {
          p_account_id: string
          p_allow_shortfall?: boolean
          p_idempotency_key: string
          p_interest_minor?: number
          p_liability_account_id: string
          p_paid_on: string
          p_principal_minor: number
          p_replaces_id?: string
        }
        Returns: {
          account_id: string
          created_at: string
          id: string
          idempotency_key: string
          interest_minor: number
          liability_account_id: string
          paid_on: string
          principal_minor: number
          replaces_id: string | null
          user_id: string
          void_idempotency_key: string | null
          void_reason: string | null
          voided_at: string | null
        }
        SetofOptions: {
          from: "*"
          to: "liability_payments"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      profile_display_name: { Args: { meta: Json }; Returns: string }
      prune_app_signals: { Args: never; Returns: number }
      rate_roma_answer: {
        Args: {
          p_comment?: string
          p_message_id: string
          p_rating: string
          p_reason?: string
          p_share?: boolean
        }
        Returns: undefined
      }
      receive_lent_money: {
        Args: {
          p_account_id: string
          p_amount_minor: number
          p_idempotency_key: string
          p_lending_id: string
          p_received_on: string
        }
        Returns: {
          created_at: string
          id: string
          idempotency_key: string
          kind: string
          lending_id: string
          transaction_id: string
          user_id: string
          void_idempotency_key: string | null
          void_reason: string | null
          voided_at: string | null
        }
        SetofOptions: {
          from: "*"
          to: "lending_events"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      record_entry_with_repeat: {
        Args: {
          p_account_id: string
          p_amount_minor: number
          p_category_id: string
          p_frequency: string
          p_idempotency_key: string
          p_note?: string
          p_occurred_on: string
          p_payment_mode?: string
          p_type: string
        }
        Returns: {
          account_id: string
          amount_minor: number
          category_id: string | null
          counter_account_id: string | null
          created_at: string
          currency: string
          due_payment_id: string | null
          id: string
          idempotency_key: string
          liability_payment_id: string | null
          note: string | null
          occurred_on: string
          occurrence_date: string | null
          payment_mode: string | null
          recurring_rule_id: string | null
          refund_of_id: string | null
          replaces_id: string | null
          type: string
          user_id: string
          void_idempotency_key: string | null
          void_reason: string | null
          voided_at: string | null
        }
        SetofOptions: {
          from: "*"
          to: "transactions"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      record_income: {
        Args: {
          p_account_id: string
          p_amount_minor: number
          p_category_id: string
          p_idempotency_key: string
          p_note?: string
          p_occurred_on: string
        }
        Returns: {
          account_id: string
          amount_minor: number
          category_id: string | null
          counter_account_id: string | null
          created_at: string
          currency: string
          due_payment_id: string | null
          id: string
          idempotency_key: string
          liability_payment_id: string | null
          note: string | null
          occurred_on: string
          occurrence_date: string | null
          payment_mode: string | null
          recurring_rule_id: string | null
          refund_of_id: string | null
          replaces_id: string | null
          type: string
          user_id: string
          void_idempotency_key: string | null
          void_reason: string | null
          voided_at: string | null
        }
        SetofOptions: {
          from: "*"
          to: "transactions"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      record_transaction: {
        Args: {
          p_account_id: string
          p_amount_minor: number
          p_category_id?: string
          p_counter_account_id?: string
          p_idempotency_key: string
          p_note?: string
          p_occurred_on: string
          p_payment_mode?: string
          p_refund_of_id?: string
          p_type: string
        }
        Returns: {
          account_id: string
          amount_minor: number
          category_id: string | null
          counter_account_id: string | null
          created_at: string
          currency: string
          due_payment_id: string | null
          id: string
          idempotency_key: string
          liability_payment_id: string | null
          note: string | null
          occurred_on: string
          occurrence_date: string | null
          payment_mode: string | null
          recurring_rule_id: string | null
          refund_of_id: string | null
          replaces_id: string | null
          type: string
          user_id: string
          void_idempotency_key: string | null
          void_reason: string | null
          voided_at: string | null
        }
        SetofOptions: {
          from: "*"
          to: "transactions"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      recurring_is_occurrence: {
        Args: {
          p_date: string
          p_end: string
          p_frequency: string
          p_start: string
        }
        Returns: boolean
      }
      recurring_month_match: {
        Args: { p_date: string; p_start: string; p_step: number }
        Returns: boolean
      }
      refund_check_link: {
        Args: { p_refund: Database["public"]["Tables"]["transactions"]["Row"] }
        Returns: undefined
      }
      remove_lending: {
        Args: {
          p_idempotency_key: string
          p_lending_id: string
          p_reason?: string
        }
        Returns: {
          account_id: string
          created_at: string
          currency: string
          expected_on: string | null
          id: string
          idempotency_key: string
          lend_transaction_id: string
          note: string | null
          person: string
          updated_at: string
          user_id: string
          void_idempotency_key: string | null
          void_reason: string | null
          voided_at: string | null
        }
        SetofOptions: {
          from: "*"
          to: "lendings"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      rename_default_expense_categories: { Args: never; Returns: number }
      repay_borrowing: {
        Args: {
          p_account_id: string
          p_allow_shortfall?: boolean
          p_borrowing_id: string
          p_idempotency_key: string
          p_interest_minor?: number
          p_paid_on: string
          p_principal_minor: number
        }
        Returns: {
          account_id: string
          created_at: string
          id: string
          idempotency_key: string
          interest_minor: number
          liability_account_id: string
          paid_on: string
          principal_minor: number
          replaces_id: string | null
          user_id: string
          void_idempotency_key: string | null
          void_reason: string | null
          voided_at: string | null
        }
        SetofOptions: {
          from: "*"
          to: "liability_payments"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      revise_loan: {
        Args: {
          p_before_tracking_on?: string
          p_capitalised_minor?: number
          p_disbursed_minor: number
          p_emi_estimate_minor: number
          p_emi_minor: number
          p_first_due_date: string
          p_idempotency_key: string
          p_instalment_months: number
          p_lender: string
          p_loan_id: string
          p_loan_type: string
          p_moratorium_interest?: string
          p_moratorium_interest_minor?: number
          p_moratorium_months?: number
          p_nickname?: string
          p_outstanding_minor: number
          p_rate_bps: number
          p_rate_kind: string
          p_sanctioned_minor: number
          p_start_mode: string
          p_tenure_months: number
          p_type_other?: string
        }
        Returns: {
          created_at: string
          id: string
          idempotency_key: string
          loan_id: string
          new_terms: Json
          old_terms: Json
          owed_after_minor: number
          owed_before_minor: number
          pending_after: number
          pending_before: number
          rebuilt: number
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "loan_revisions"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      roma_begin_request: {
        Args: { p_model: string; p_provider: string }
        Returns: {
          outcome: string
          request_id: string
        }[]
      }
      roma_counted_usd: {
        Args: { p_row: Database["public"]["Tables"]["roma_usage"]["Row"] }
        Returns: number
      }
      roma_knowledge_embed: { Args: { p_request_id: string }; Returns: boolean }
      roma_prune_conversations: { Args: never; Returns: number }
      roma_record_turn: {
        Args: {
          p_answer: string
          p_as_of: string
          p_card?: Json
          p_citations?: Json
          p_conversation_id: string
          p_periods: unknown[]
          p_plan?: Json
          p_question: string
          p_request_id: string
          p_sent_descriptions: boolean
          p_tax?: Json
          p_tools: string[]
        }
        Returns: {
          conversation_id: string
          seq: number
        }[]
      }
      roma_release_request: { Args: { p_request_id: string }; Returns: boolean }
      roma_search_begin: {
        Args: { p_plan?: boolean; p_provider: string; p_request_id: string }
        Returns: {
          credits: number
          outcome: string
        }[]
      }
      roma_search_counted: {
        Args: {
          p_row: Database["public"]["Tables"]["roma_search_usage"]["Row"]
        }
        Returns: number
      }
      roma_search_release: { Args: { p_request_id: string }; Returns: boolean }
      roma_search_remaining: {
        Args: never
        Returns: {
          credits: number
          limited_by: string
          outcome: string
        }[]
      }
      roma_search_settle: {
        Args: { p_credits: number; p_request_id: string }
        Returns: boolean
      }
      roma_settle_request: {
        Args: {
          p_cost_usd: number
          p_input_tokens: number
          p_outcome?: string
          p_output_tokens: number
          p_request_id: string
        }
        Returns: boolean
      }
      search_instruments: {
        Args: { p_limit?: number; p_query: string }
        Returns: {
          created_at: string
          fund_house: string | null
          id: string
          isin: string | null
          kind: string
          last_price_scaled: number
          name: string
          payout: string | null
          plan: string | null
          price_date: string
          scheme_category: string | null
          scheme_type: string | null
          sip_eligible: boolean | null
          source: string
          source_code: string
          symbol: string | null
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "instruments"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      search_sip_funds: {
        Args: { p_limit?: number; p_query: string }
        Returns: {
          created_at: string
          fund_house: string | null
          id: string
          isin: string | null
          kind: string
          last_price_scaled: number
          name: string
          payout: string | null
          plan: string | null
          price_date: string
          scheme_category: string | null
          scheme_type: string | null
          sip_eligible: boolean | null
          source: string
          source_code: string
          symbol: string | null
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "instruments"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      server_import_categories_begin: {
        Args: { p_model: string; p_provider: string; p_server_key: string }
        Returns: { outcome: string; request_id: string }[]
      }
      server_import_categories_release: { Args: { p_request_id: string; p_server_key: string }; Returns: boolean }
      server_import_categories_settle: {
        Args: { p_cost_usd: number; p_input_tokens: number; p_output_tokens: number; p_request_id: string; p_server_key: string }
        Returns: boolean
      }
      server_roma_begin_request: {
        Args: { p_model: string; p_provider: string; p_server_key: string }
        Returns: { outcome: string; request_id: string }[]
      }
      server_roma_release_request: { Args: { p_request_id: string; p_server_key: string }; Returns: boolean }
      server_roma_search_begin: {
        Args: { p_plan?: boolean; p_provider: string; p_request_id: string; p_server_key: string }
        Returns: { credits: number; outcome: string }[]
      }
      server_roma_search_release: { Args: { p_request_id: string; p_server_key: string }; Returns: boolean }
      server_roma_search_settle: { Args: { p_credits: number; p_request_id: string; p_server_key: string }; Returns: boolean }
      server_roma_settle_request: {
        Args: {
          p_cost_usd: number
          p_input_tokens: number
          p_outcome?: string
          p_output_tokens: number
          p_request_id: string
          p_server_key: string
        }
        Returns: boolean
      }
      set_borrowing_archived: {
        Args: { p_archived: boolean; p_borrowing_id: string }
        Returns: {
          account_id: string
          amount_to_return_minor: number
          archived_at: string | null
          borrowed_minor: number
          created_at: string
          currency: string
          id: string
          idempotency_key: string
          instalment_count: number | null
          lender: string
          reason: string | null
          receipt_transaction_id: string | null
          received_on: string | null
          relationship: string | null
          repay_from_account_id: string | null
          return_on: string | null
          return_plan: string | null
          updated_at: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "borrowings"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      set_borrowing_return_plan: {
        Args: {
          p_amount_to_return_minor: number
          p_borrowing_id: string
          p_instalment_count?: number
          p_pay_from_account_id?: string
          p_return_on?: string
          p_return_plan?: string
        }
        Returns: {
          account_id: string
          amount_to_return_minor: number
          archived_at: string | null
          borrowed_minor: number
          created_at: string
          currency: string
          id: string
          idempotency_key: string
          instalment_count: number | null
          lender: string
          reason: string | null
          receipt_transaction_id: string | null
          received_on: string | null
          relationship: string | null
          repay_from_account_id: string | null
          return_on: string | null
          return_plan: string | null
          updated_at: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "borrowings"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      set_card_archived: {
        Args: { p_archived: boolean; p_card_id: string }
        Returns: {
          account_id: string
          archived_at: string | null
          created_at: string
          currency: string
          due_day: number
          id: string
          idempotency_key: string
          issuer: string
          limit_minor: number
          nickname: string | null
          opening_owed_minor: number
          product: string | null
          product_other: boolean
          statement_day: number
          tracking_started_on: string
          updated_at: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "credit_cards"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      set_cash_on_hand: {
        Args: { p_account_id: string; p_amount_minor: number }
        Returns: {
          archived_at: string | null
          bank_type: string | null
          created_at: string
          currency: string
          id: string
          institution: string | null
          kind: string
          last4: string | null
          name: string
          opening_balance_date: string
          opening_balance_minor: number
          updated_at: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "accounts"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      set_category_budget: {
        Args: {
          p_amount_minor: number
          p_category_id: string
          p_effective_from: string
        }
        Returns: {
          amount_minor: number
          category_id: string
          created_at: string
          currency: string
          effective_from: string
          id: string
          updated_at: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "budgets"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      set_import_payees_consent: { Args: { p_allow: boolean }; Returns: string }
      set_loan_archived: {
        Args: { p_archived: boolean; p_loan_id: string }
        Returns: {
          account_id: string
          archived_at: string | null
          capitalised_minor: number
          card_id: string | null
          created_at: string
          currency: string
          disbursed_minor: number
          emi_estimate_minor: number
          emi_minor: number
          first_due_date: string
          id: string
          idempotency_key: string
          instalment_months: number
          lender: string
          loan_type: string
          moratorium_interest: string | null
          moratorium_months: number
          nickname: string | null
          opening_outstanding_minor: number
          rate_bps: number
          rate_kind: string
          sanctioned_minor: number
          start_mode: string
          tenure_months: number
          tracking_started_on: string
          type_other: string | null
          updated_at: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "loans"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      set_recurring_rule_archived: {
        Args: { p_archived: boolean; p_rule_id: string }
        Returns: {
          account_id: string
          amount_minor: number
          archived_at: string | null
          category_id: string | null
          counter_account_id: string | null
          created_at: string
          currency: string
          end_date: string | null
          frequency: string
          id: string
          idempotency_key: string
          note: string | null
          payment_mode: string | null
          start_date: string
          type: string
          updated_at: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "recurring_rules"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      set_spend_limit: {
        Args: {
          p_amount_minor: number
          p_period: string
          p_period_days?: number
        }
        Returns: {
          amount_minor: number
          created_at: string
          currency: string
          period: string
          period_days: number | null
          starts_on: string
          updated_at: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "spend_limits"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      set_statutory_due_archived: {
        Args: { p_archived: boolean; p_statutory_due_id: string }
        Returns: {
          amount_minor: number
          archived_at: string | null
          created_at: string
          currency: string
          description: string | null
          due_date: string
          due_type: string
          id: string
          idempotency_key: string
          issued_city: string | null
          issued_state: string | null
          pay_from_account_id: string | null
          updated_at: string
          user_id: string
          vehicle_kind: string | null
        }
        SetofOptions: {
          from: "*"
          to: "statutory_dues"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      skip_recurring_occurrence: {
        Args: {
          p_idempotency_key: string
          p_occurrence_date: string
          p_reason?: string
          p_rule_id: string
        }
        Returns: {
          created_at: string
          id: string
          idempotency_key: string
          occurrence_date: string
          reason: string | null
          rule_id: string
          undone_at: string | null
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "recurring_skips"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      statutory_check_pay_from: {
        Args: { p_account_id: string; p_currency: string; p_user_id: string }
        Returns: undefined
      }
      statutory_paid: { Args: { p_due_item_id: string }; Returns: number }
      statutory_sync_due: {
        Args: { p_statutory_due_id: string }
        Returns: undefined
      }
      stop_investment_sip: { Args: { p_id: string }; Returns: string }
      system_category_id: {
        Args: { p_key: string; p_user_id: string }
        Returns: string
      }
      take_action_slot: { Args: { p_action: string }; Returns: boolean }
      transaction_summary: {
        Args: {
          p_account_id?: string
          p_amount_minor?: number
          p_category_id?: string
          p_from: string
          p_query?: string
          p_to: string
        }
        Returns: {
          currency: string
          expense_count: number
          expense_minor: number
          income_count: number
          income_minor: number
          refund_count: number
          refund_minor: number
          transfer_count: number
        }[]
      }
      transactions_matching: {
        Args: {
          p_account_id: string
          p_amount_minor: number
          p_category_id: string
          p_from: string
          p_query: string
          p_to: string
        }
        Returns: {
          account_id: string
          amount_minor: number
          category_id: string | null
          counter_account_id: string | null
          created_at: string
          currency: string
          due_payment_id: string | null
          id: string
          idempotency_key: string
          liability_payment_id: string | null
          note: string | null
          occurred_on: string
          occurrence_date: string | null
          payment_mode: string | null
          recurring_rule_id: string | null
          refund_of_id: string | null
          replaces_id: string | null
          type: string
          user_id: string
          void_idempotency_key: string | null
          void_reason: string | null
          voided_at: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "transactions"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      undo_recurring_skip: {
        Args: { p_occurrence_date: string; p_rule_id: string }
        Returns: {
          created_at: string
          id: string
          idempotency_key: string
          occurrence_date: string
          reason: string | null
          rule_id: string
          undone_at: string | null
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "recurring_skips"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      update_borrowing: {
        Args: {
          p_borrowing_id: string
          p_lender: string
          p_reason?: string
          p_relationship: string
        }
        Returns: {
          account_id: string
          amount_to_return_minor: number
          archived_at: string | null
          borrowed_minor: number
          created_at: string
          currency: string
          id: string
          idempotency_key: string
          instalment_count: number | null
          lender: string
          reason: string | null
          receipt_transaction_id: string | null
          received_on: string | null
          relationship: string | null
          repay_from_account_id: string | null
          return_on: string | null
          return_plan: string | null
          updated_at: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "borrowings"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      update_card: {
        Args: {
          p_card_id: string
          p_due_day: number
          p_issuer: string
          p_limit_minor: number
          p_nickname?: string
          p_product?: string
          p_product_other?: boolean
          p_statement_day: number
        }
        Returns: {
          account_id: string
          archived_at: string | null
          created_at: string
          currency: string
          due_day: number
          id: string
          idempotency_key: string
          issuer: string
          limit_minor: number
          nickname: string | null
          opening_owed_minor: number
          product: string | null
          product_other: boolean
          statement_day: number
          tracking_started_on: string
          updated_at: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "credit_cards"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      update_lending: {
        Args: {
          p_expected_on?: string
          p_lending_id: string
          p_note?: string
          p_person: string
        }
        Returns: {
          account_id: string
          created_at: string
          currency: string
          expected_on: string | null
          id: string
          idempotency_key: string
          lend_transaction_id: string
          note: string | null
          person: string
          updated_at: string
          user_id: string
          void_idempotency_key: string | null
          void_reason: string | null
          voided_at: string | null
        }
        SetofOptions: {
          from: "*"
          to: "lendings"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      update_loan: {
        Args: {
          p_emi_minor: number
          p_lender: string
          p_loan_id: string
          p_loan_type: string
          p_nickname?: string
          p_rate_bps: number
          p_rate_kind: string
          p_sanctioned_minor: number
          p_type_other?: string
        }
        Returns: {
          account_id: string
          archived_at: string | null
          capitalised_minor: number
          card_id: string | null
          created_at: string
          currency: string
          disbursed_minor: number
          emi_estimate_minor: number
          emi_minor: number
          first_due_date: string
          id: string
          idempotency_key: string
          instalment_months: number
          lender: string
          loan_type: string
          moratorium_interest: string | null
          moratorium_months: number
          nickname: string | null
          opening_outstanding_minor: number
          rate_bps: number
          rate_kind: string
          sanctioned_minor: number
          start_mode: string
          tenure_months: number
          tracking_started_on: string
          type_other: string | null
          updated_at: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "loans"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      update_recurring_rule: {
        Args: {
          p_account_id: string
          p_amount_minor: number
          p_category_id?: string
          p_counter_account_id?: string
          p_end_date?: string
          p_note?: string
          p_payment_mode?: string
          p_rule_id: string
        }
        Returns: {
          account_id: string
          amount_minor: number
          archived_at: string | null
          category_id: string | null
          counter_account_id: string | null
          created_at: string
          currency: string
          end_date: string | null
          frequency: string
          id: string
          idempotency_key: string
          note: string | null
          payment_mode: string | null
          start_date: string
          type: string
          updated_at: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "recurring_rules"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      update_statutory_due: {
        Args: {
          p_amount_minor: number
          p_description?: string
          p_due_date: string
          p_issued_city?: string
          p_issued_state?: string
          p_pay_from_account_id?: string
          p_statutory_due_id: string
          p_vehicle_kind?: string
        }
        Returns: {
          amount_minor: number
          archived_at: string | null
          created_at: string
          currency: string
          description: string | null
          due_date: string
          due_type: string
          id: string
          idempotency_key: string
          issued_city: string | null
          issued_state: string | null
          pay_from_account_id: string | null
          updated_at: string
          user_id: string
          vehicle_kind: string | null
        }
        SetofOptions: {
          from: "*"
          to: "statutory_dues"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      user_local_today: { Args: { p_user_id: string }; Returns: string }
      void_due_payment: {
        Args: {
          p_idempotency_key: string
          p_payment_id: string
          p_reason?: string
        }
        Returns: {
          account_id: string
          allows_parts: boolean
          capitalised_minor: number
          created_at: string
          due_item_id: string
          fees_minor: number
          id: string
          idempotency_key: string
          interest_minor: number
          paid_on: string
          principal_minor: number
          replaces_id: string | null
          user_id: string
          void_idempotency_key: string | null
          void_reason: string | null
          voided_at: string | null
        }
        SetofOptions: {
          from: "*"
          to: "due_payments"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      void_lending_event: {
        Args: {
          p_event_id: string
          p_idempotency_key: string
          p_reason?: string
        }
        Returns: {
          created_at: string
          id: string
          idempotency_key: string
          kind: string
          lending_id: string
          transaction_id: string
          user_id: string
          void_idempotency_key: string | null
          void_reason: string | null
          voided_at: string | null
        }
        SetofOptions: {
          from: "*"
          to: "lending_events"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      void_liability_payment: {
        Args: {
          p_idempotency_key: string
          p_payment_id: string
          p_reason?: string
        }
        Returns: {
          account_id: string
          created_at: string
          id: string
          idempotency_key: string
          interest_minor: number
          liability_account_id: string
          paid_on: string
          principal_minor: number
          replaces_id: string | null
          user_id: string
          void_idempotency_key: string | null
          void_reason: string | null
          voided_at: string | null
        }
        SetofOptions: {
          from: "*"
          to: "liability_payments"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      void_transaction: {
        Args: {
          p_idempotency_key: string
          p_reason?: string
          p_transaction_id: string
        }
        Returns: {
          account_id: string
          amount_minor: number
          category_id: string | null
          counter_account_id: string | null
          created_at: string
          currency: string
          due_payment_id: string | null
          id: string
          idempotency_key: string
          liability_payment_id: string | null
          note: string | null
          occurred_on: string
          occurrence_date: string | null
          payment_mode: string | null
          recurring_rule_id: string | null
          refund_of_id: string | null
          replaces_id: string | null
          type: string
          user_id: string
          void_idempotency_key: string | null
          void_reason: string | null
          voided_at: string | null
        }
        SetofOptions: {
          from: "*"
          to: "transactions"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      write_off_lending: {
        Args: { p_idempotency_key: string; p_lending_id: string; p_on?: string }
        Returns: {
          created_at: string
          id: string
          idempotency_key: string
          kind: string
          lending_id: string
          transaction_id: string
          user_id: string
          void_idempotency_key: string | null
          void_reason: string | null
          voided_at: string | null
        }
        SetofOptions: {
          from: "*"
          to: "lending_events"
          isOneToOne: true
          isSetofReturn: false
        }
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
