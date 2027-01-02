
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "asaas_customers": {
                  Row: {
                    "created_at": string,"driver_id": string,"environment": string,"external_id": string,"id": string,"tenant_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"driver_id": string,"environment": string,"external_id": string,"id"?: string,"tenant_id"?: string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"driver_id"?: string,"environment"?: string,"external_id"?: string,"id"?: string,"tenant_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "asaas_customers_driver_id_fkey"
      columns: ["driver_id"]
isOneToOne: false
      referencedRelation: "drivers"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "asaas_customers_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"audit_logs": {
                  Row: {
                    "action": string,"actor_email": string | null,"actor_id": string | null,"changed_fields": (string)[] | null,"context": Json | null,"id": string,"new_data": Json | null,"occurred_at": string,"old_data": Json | null,"record_id": string | null,"table_name": string | null,"tenant_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"actor_email"?: string | null,"actor_id"?: string | null,"changed_fields"?: (string)[] | null,"context"?: Json | null,"id"?: string,"new_data"?: Json | null,"occurred_at"?: string,"old_data"?: Json | null,"record_id"?: string | null,"table_name"?: string | null,"tenant_id"?: string | null
                  }
                  Update: {
                    "action"?: string,"actor_email"?: string | null,"actor_id"?: string | null,"changed_fields"?: (string)[] | null,"context"?: Json | null,"id"?: string,"new_data"?: Json | null,"occurred_at"?: string,"old_data"?: Json | null,"record_id"?: string | null,"table_name"?: string | null,"tenant_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "audit_logs_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"company_settings": {
                  Row: {
                    "address_city": string | null,"address_complement": string | null,"address_district": string | null,"address_number": string | null,"address_state": string | null,"address_street": string | null,"address_zip": string | null,"bank_account": string | null,"bank_account_type": string | null,"bank_agency": string | null,"bank_code": string | null,"bank_holder_document": string | null,"bank_holder_name": string | null,"bank_name": string | null,"cnpj": string | null,"contract_jurisdiction": string | null,"cpf": string | null,"created_at": string,"email": string | null,"expiry_alert_days": number,"grace_days": number,"id": number,"late_fee_percent": number,"legal_name": string | null,"legal_rep_cpf": string | null,"legal_rep_name": string | null,"logo_path": string | null,"marital_status": Database["public"]['Enums']["marital_status"] | null,"monthly_interest_percent": number,"municipal_registration": string | null,"nationality": string | null,"person_type": string,"phone": string | null,"pix_key": string | null,"pix_key_type": string | null,"profession": string | null,"require_signed_contract": boolean,"rg": string | null,"rg_issuer": string | null,"state_registration": string | null,"tenant_id": string,"trade_name": string | null,"updated_at": string,"updated_by": string | null,"website": string | null,"whatsapp": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "address_city"?: string | null,"address_complement"?: string | null,"address_district"?: string | null,"address_number"?: string | null,"address_state"?: string | null,"address_street"?: string | null,"address_zip"?: string | null,"bank_account"?: string | null,"bank_account_type"?: string | null,"bank_agency"?: string | null,"bank_code"?: string | null,"bank_holder_document"?: string | null,"bank_holder_name"?: string | null,"bank_name"?: string | null,"cnpj"?: string | null,"contract_jurisdiction"?: string | null,"cpf"?: string | null,"created_at"?: string,"email"?: string | null,"expiry_alert_days"?: number,"grace_days"?: number,"id"?: number,"late_fee_percent"?: number,"legal_name"?: string | null,"legal_rep_cpf"?: string | null,"legal_rep_name"?: string | null,"logo_path"?: string | null,"marital_status"?: Database["public"]['Enums']["marital_status"] | null,"monthly_interest_percent"?: number,"municipal_registration"?: string | null,"nationality"?: string | null,"person_type"?: string,"phone"?: string | null,"pix_key"?: string | null,"pix_key_type"?: string | null,"profession"?: string | null,"require_signed_contract"?: boolean,"rg"?: string | null,"rg_issuer"?: string | null,"state_registration"?: string | null,"tenant_id"?: string,"trade_name"?: string | null,"updated_at"?: string,"updated_by"?: string | null,"website"?: string | null,"whatsapp"?: string | null
                  }
                  Update: {
                    "address_city"?: string | null,"address_complement"?: string | null,"address_district"?: string | null,"address_number"?: string | null,"address_state"?: string | null,"address_street"?: string | null,"address_zip"?: string | null,"bank_account"?: string | null,"bank_account_type"?: string | null,"bank_agency"?: string | null,"bank_code"?: string | null,"bank_holder_document"?: string | null,"bank_holder_name"?: string | null,"bank_name"?: string | null,"cnpj"?: string | null,"contract_jurisdiction"?: string | null,"cpf"?: string | null,"created_at"?: string,"email"?: string | null,"expiry_alert_days"?: number,"grace_days"?: number,"id"?: number,"late_fee_percent"?: number,"legal_name"?: string | null,"legal_rep_cpf"?: string | null,"legal_rep_name"?: string | null,"logo_path"?: string | null,"marital_status"?: Database["public"]['Enums']["marital_status"] | null,"monthly_interest_percent"?: number,"municipal_registration"?: string | null,"nationality"?: string | null,"person_type"?: string,"phone"?: string | null,"pix_key"?: string | null,"pix_key_type"?: string | null,"profession"?: string | null,"require_signed_contract"?: boolean,"rg"?: string | null,"rg_issuer"?: string | null,"state_registration"?: string | null,"tenant_id"?: string,"trade_name"?: string | null,"updated_at"?: string,"updated_by"?: string | null,"website"?: string | null,"whatsapp"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "company_settings_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: true
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "company_settings_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"contract_documents": {
                  Row: {
                    "created_at": string,"file_name": string | null,"id": string,"kind": Database["public"]['Enums']["contract_document_kind"],"sha256": string,"size_bytes": number,"storage_path": string,"tenant_id": string,"uploaded_by": string | null,"version_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"file_name"?: string | null,"id"?: string,"kind": Database["public"]['Enums']["contract_document_kind"],"sha256": string,"size_bytes": number,"storage_path": string,"tenant_id"?: string,"uploaded_by"?: string | null,"version_id": string
                  }
                  Update: {
                    "created_at"?: string,"file_name"?: string | null,"id"?: string,"kind"?: Database["public"]['Enums']["contract_document_kind"],"sha256"?: string,"size_bytes"?: number,"storage_path"?: string,"tenant_id"?: string,"uploaded_by"?: string | null,"version_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "contract_documents_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "contract_documents_uploaded_by_fkey"
      columns: ["uploaded_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "contract_documents_version_id_fkey"
      columns: ["version_id"]
isOneToOne: false
      referencedRelation: "contract_versions"
      referencedColumns: ["id"]
    }
                  ]
                },"contract_templates": {
                  Row: {
                    "clauses": NonNullable<Json>,"created_at": string,"created_by": string | null,"id": string,"is_current": boolean,"kind": Database["public"]['Enums']["contract_kind"],"layout": string,"legal_reviewed": boolean,"name": string,"notes": string | null,"published_at": string | null,"published_by": string | null,"tenant_id": string,"updated_at": string,"updated_by": string | null,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "clauses": NonNullable<Json>,"created_at"?: string,"created_by"?: string | null,"id"?: string,"is_current"?: boolean,"kind"?: Database["public"]['Enums']["contract_kind"],"layout"?: string,"legal_reviewed"?: boolean,"name": string,"notes"?: string | null,"published_at"?: string | null,"published_by"?: string | null,"tenant_id"?: string,"updated_at"?: string,"updated_by"?: string | null,"version": number
                  }
                  Update: {
                    "clauses"?: NonNullable<Json>,"created_at"?: string,"created_by"?: string | null,"id"?: string,"is_current"?: boolean,"kind"?: Database["public"]['Enums']["contract_kind"],"layout"?: string,"legal_reviewed"?: boolean,"name"?: string,"notes"?: string | null,"published_at"?: string | null,"published_by"?: string | null,"tenant_id"?: string,"updated_at"?: string,"updated_by"?: string | null,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "contract_templates_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "contract_templates_published_by_fkey"
      columns: ["published_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "contract_templates_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "contract_templates_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"contract_versions": {
                  Row: {
                    "cancel_reason": string | null,"canceled_at": string | null,"canceled_by": string | null,"contract_id": string,"data": NonNullable<Json>,"generated_at": string,"generated_by": string | null,"id": string,"sent_at": string | null,"sent_by": string | null,"sent_channel": Database["public"]['Enums']["contract_delivery_channel"] | null,"sent_to": string | null,"signature_detected": boolean | null,"signed_at": string | null,"signed_on": string | null,"signed_registered_by": string | null,"status": Database["public"]['Enums']["contract_status"],"superseded_at": string | null,"superseded_by": string | null,"template_id": string,"tenant_id": string,"updated_at": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "cancel_reason"?: string | null,"canceled_at"?: string | null,"canceled_by"?: string | null,"contract_id": string,"data": NonNullable<Json>,"generated_at"?: string,"generated_by"?: string | null,"id": string,"sent_at"?: string | null,"sent_by"?: string | null,"sent_channel"?: Database["public"]['Enums']["contract_delivery_channel"] | null,"sent_to"?: string | null,"signature_detected"?: boolean | null,"signed_at"?: string | null,"signed_on"?: string | null,"signed_registered_by"?: string | null,"status"?: Database["public"]['Enums']["contract_status"],"superseded_at"?: string | null,"superseded_by"?: string | null,"template_id": string,"tenant_id"?: string,"updated_at"?: string,"version": number
                  }
                  Update: {
                    "cancel_reason"?: string | null,"canceled_at"?: string | null,"canceled_by"?: string | null,"contract_id"?: string,"data"?: NonNullable<Json>,"generated_at"?: string,"generated_by"?: string | null,"id"?: string,"sent_at"?: string | null,"sent_by"?: string | null,"sent_channel"?: Database["public"]['Enums']["contract_delivery_channel"] | null,"sent_to"?: string | null,"signature_detected"?: boolean | null,"signed_at"?: string | null,"signed_on"?: string | null,"signed_registered_by"?: string | null,"status"?: Database["public"]['Enums']["contract_status"],"superseded_at"?: string | null,"superseded_by"?: string | null,"template_id"?: string,"tenant_id"?: string,"updated_at"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "contract_versions_canceled_by_fkey"
      columns: ["canceled_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "contract_versions_contract_id_fkey"
      columns: ["contract_id"]
isOneToOne: false
      referencedRelation: "contracts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "contract_versions_generated_by_fkey"
      columns: ["generated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "contract_versions_sent_by_fkey"
      columns: ["sent_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "contract_versions_signed_registered_by_fkey"
      columns: ["signed_registered_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "contract_versions_superseded_by_fkey"
      columns: ["superseded_by"]
isOneToOne: false
      referencedRelation: "contract_versions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "contract_versions_template_id_fkey"
      columns: ["template_id"]
isOneToOne: false
      referencedRelation: "contract_templates"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "contract_versions_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"contracts": {
                  Row: {
                    "created_at": string,"created_by": string | null,"current_version_id": string | null,"driver_id": string,"id": string,"number": number,"rental_id": string,"status": Database["public"]['Enums']["contract_status"],"tenant_id": string,"updated_at": string,"vehicle_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"current_version_id"?: string | null,"driver_id": string,"id"?: string,"number": number,"rental_id": string,"status"?: Database["public"]['Enums']["contract_status"],"tenant_id"?: string,"updated_at"?: string,"vehicle_id": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"current_version_id"?: string | null,"driver_id"?: string,"id"?: string,"number"?: number,"rental_id"?: string,"status"?: Database["public"]['Enums']["contract_status"],"tenant_id"?: string,"updated_at"?: string,"vehicle_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "contracts_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "contracts_current_version_fkey"
      columns: ["current_version_id"]
isOneToOne: false
      referencedRelation: "contract_versions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "contracts_driver_id_fkey"
      columns: ["driver_id"]
isOneToOne: false
      referencedRelation: "drivers"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "contracts_rental_id_fkey"
      columns: ["rental_id"]
isOneToOne: true
      referencedRelation: "rental_deposits"
      referencedColumns: ["rental_id"]
    },{
      foreignKeyName: "contracts_rental_id_fkey"
      columns: ["rental_id"]
isOneToOne: true
      referencedRelation: "rentals"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "contracts_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "contracts_vehicle_id_fkey"
      columns: ["vehicle_id"]
isOneToOne: false
      referencedRelation: "vehicles"
      referencedColumns: ["id"]
    }
                  ]
                },"deposit_movements": {
                  Row: {
                    "amount": number,"created_at": string,"created_by": string | null,"id": string,"kind": Database["public"]['Enums']["deposit_movement_kind"],"method": Database["public"]['Enums']["payment_method"] | null,"moved_on": string,"reason": string | null,"rental_id": string,"reversal_reason": string | null,"reversed_at": string | null,"reversed_by": string | null,"tenant_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"created_at"?: string,"created_by"?: string | null,"id"?: string,"kind": Database["public"]['Enums']["deposit_movement_kind"],"method"?: Database["public"]['Enums']["payment_method"] | null,"moved_on": string,"reason"?: string | null,"rental_id": string,"reversal_reason"?: string | null,"reversed_at"?: string | null,"reversed_by"?: string | null,"tenant_id"?: string,"updated_at"?: string
                  }
                  Update: {
                    "amount"?: number,"created_at"?: string,"created_by"?: string | null,"id"?: string,"kind"?: Database["public"]['Enums']["deposit_movement_kind"],"method"?: Database["public"]['Enums']["payment_method"] | null,"moved_on"?: string,"reason"?: string | null,"rental_id"?: string,"reversal_reason"?: string | null,"reversed_at"?: string | null,"reversed_by"?: string | null,"tenant_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "deposit_movements_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "deposit_movements_rental_id_fkey"
      columns: ["rental_id"]
isOneToOne: false
      referencedRelation: "rental_deposits"
      referencedColumns: ["rental_id"]
    },{
      foreignKeyName: "deposit_movements_rental_id_fkey"
      columns: ["rental_id"]
isOneToOne: false
      referencedRelation: "rentals"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "deposit_movements_reversed_by_fkey"
      columns: ["reversed_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "deposit_movements_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"driver_documents": {
                  Row: {
                    "created_at": string,"driver_id": string,"file_name": string | null,"id": string,"kind": Database["public"]['Enums']["driver_document_kind"],"mime_type": string,"sha256": string | null,"size_bytes": number,"storage_path": string,"tenant_id": string,"thumb_path": string | null,"uploaded_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"driver_id": string,"file_name"?: string | null,"id"?: string,"kind": Database["public"]['Enums']["driver_document_kind"],"mime_type": string,"sha256"?: string | null,"size_bytes": number,"storage_path": string,"tenant_id"?: string,"thumb_path"?: string | null,"uploaded_by"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"driver_id"?: string,"file_name"?: string | null,"id"?: string,"kind"?: Database["public"]['Enums']["driver_document_kind"],"mime_type"?: string,"sha256"?: string | null,"size_bytes"?: number,"storage_path"?: string,"tenant_id"?: string,"thumb_path"?: string | null,"uploaded_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "driver_documents_driver_id_fkey"
      columns: ["driver_id"]
isOneToOne: false
      referencedRelation: "drivers"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "driver_documents_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "driver_documents_uploaded_by_fkey"
      columns: ["uploaded_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"driver_lead_files": {
                  Row: {
                    "created_at": string,"id": string,"kind": string,"lead_id": string,"mime_type": string,"size_bytes": number,"storage_path": string,"tenant_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"kind": string,"lead_id": string,"mime_type": string,"size_bytes": number,"storage_path": string,"tenant_id": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"kind"?: string,"lead_id"?: string,"mime_type"?: string,"size_bytes"?: number,"storage_path"?: string,"tenant_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "driver_lead_files_lead_id_fkey"
      columns: ["lead_id"]
isOneToOne: false
      referencedRelation: "driver_leads"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "driver_lead_files_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"driver_leads": {
                  Row: {
                    "app_experience": string,"apps": (string)[],"black_category": boolean,"can_afford": boolean,"confirmation_sent_at": string | null,"consent_at": string,"consent_text": string,"cpf": string,"created_at": string,"decided_at": string | null,"decided_by": string | null,"decision_note": string | null,"decision_sent_at": string | null,"driver_id": string | null,"email": string,"ev_experience": boolean | null,"full_name": string,"has_garage": boolean,"home_address": string,"id": string,"instagram": string | null,"ip_hash": string | null,"km_per_day": number,"listing_id": string | null,"model_interest": string,"other_occupation": boolean,"other_occupation_detail": string | null,"parking_address": string,"parking_same_as_home": boolean,"private_rides": boolean,"ref1_name": string,"ref1_phone": string,"ref1_relation": string | null,"ref2_name": string,"ref2_phone": string,"ref2_relation": string | null,"rg": string,"status": Database["public"]['Enums']["driver_lead_status"],"submit_token_hash": string | null,"submitted_at": string | null,"tenant_id": string,"tenant_notified_at": string | null,"updated_at": string,"utm": NonNullable<Json>,"vehicle_id": string | null,"vehicle_label": string,"whatsapp": string,"work_end": string,"work_start": string
                  }
                  ComputedFields: never
                  Insert: {
                    "app_experience": string,"apps": (string)[],"black_category": boolean,"can_afford": boolean,"confirmation_sent_at"?: string | null,"consent_at"?: string,"consent_text": string,"cpf": string,"created_at"?: string,"decided_at"?: string | null,"decided_by"?: string | null,"decision_note"?: string | null,"decision_sent_at"?: string | null,"driver_id"?: string | null,"email": string,"ev_experience"?: boolean | null,"full_name": string,"has_garage": boolean,"home_address": string,"id"?: string,"instagram"?: string | null,"ip_hash"?: string | null,"km_per_day": number,"listing_id"?: string | null,"model_interest": string,"other_occupation": boolean,"other_occupation_detail"?: string | null,"parking_address": string,"parking_same_as_home"?: boolean,"private_rides": boolean,"ref1_name": string,"ref1_phone": string,"ref1_relation"?: string | null,"ref2_name": string,"ref2_phone": string,"ref2_relation"?: string | null,"rg": string,"status"?: Database["public"]['Enums']["driver_lead_status"],"submit_token_hash"?: string | null,"submitted_at"?: string | null,"tenant_id": string,"tenant_notified_at"?: string | null,"updated_at"?: string,"utm"?: NonNullable<Json>,"vehicle_id"?: string | null,"vehicle_label": string,"whatsapp": string,"work_end": string,"work_start": string
                  }
                  Update: {
                    "app_experience"?: string,"apps"?: (string)[],"black_category"?: boolean,"can_afford"?: boolean,"confirmation_sent_at"?: string | null,"consent_at"?: string,"consent_text"?: string,"cpf"?: string,"created_at"?: string,"decided_at"?: string | null,"decided_by"?: string | null,"decision_note"?: string | null,"decision_sent_at"?: string | null,"driver_id"?: string | null,"email"?: string,"ev_experience"?: boolean | null,"full_name"?: string,"has_garage"?: boolean,"home_address"?: string,"id"?: string,"instagram"?: string | null,"ip_hash"?: string | null,"km_per_day"?: number,"listing_id"?: string | null,"model_interest"?: string,"other_occupation"?: boolean,"other_occupation_detail"?: string | null,"parking_address"?: string,"parking_same_as_home"?: boolean,"private_rides"?: boolean,"ref1_name"?: string,"ref1_phone"?: string,"ref1_relation"?: string | null,"ref2_name"?: string,"ref2_phone"?: string,"ref2_relation"?: string | null,"rg"?: string,"status"?: Database["public"]['Enums']["driver_lead_status"],"submit_token_hash"?: string | null,"submitted_at"?: string | null,"tenant_id"?: string,"tenant_notified_at"?: string | null,"updated_at"?: string,"utm"?: NonNullable<Json>,"vehicle_id"?: string | null,"vehicle_label"?: string,"whatsapp"?: string,"work_end"?: string,"work_start"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "driver_leads_decided_by_fkey"
      columns: ["decided_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "driver_leads_driver_id_fkey"
      columns: ["driver_id"]
isOneToOne: false
      referencedRelation: "drivers"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "driver_leads_listing_id_fkey"
      columns: ["listing_id"]
isOneToOne: false
      referencedRelation: "vehicle_listings"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "driver_leads_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "driver_leads_vehicle_id_fkey"
      columns: ["vehicle_id"]
isOneToOne: false
      referencedRelation: "vehicles"
      referencedColumns: ["id"]
    }
                  ]
                },"drivers": {
                  Row: {
                    "address_city": string | null,"address_complement": string | null,"address_district": string | null,"address_number": string | null,"address_state": string | null,"address_street": string | null,"address_zip": string | null,"apps": (string)[],"birth_date": string,"cnh_category": string,"cnh_ear": boolean,"cnh_expiry_date": string,"cnh_number": string,"cpf": string,"created_at": string,"created_by": string | null,"deleted_at": string | null,"deleted_by": string | null,"email": string | null,"experience_years": number | null,"full_name": string,"id": string,"marital_status": Database["public"]['Enums']["marital_status"] | null,"mobile_phone": string,"notes": string | null,"rg": string | null,"rg_issuer": string | null,"search_name": string | null,"status": Database["public"]['Enums']["driver_status"],"status_reason": string | null,"tenant_id": string,"updated_at": string,"updated_by": string | null,"whatsapp": string | null,"whatsapp_opt_out_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "address_city"?: string | null,"address_complement"?: string | null,"address_district"?: string | null,"address_number"?: string | null,"address_state"?: string | null,"address_street"?: string | null,"address_zip"?: string | null,"apps"?: (string)[],"birth_date": string,"cnh_category": string,"cnh_ear"?: boolean,"cnh_expiry_date": string,"cnh_number": string,"cpf": string,"created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"deleted_by"?: string | null,"email"?: string | null,"experience_years"?: number | null,"full_name": string,"id"?: string,"marital_status"?: Database["public"]['Enums']["marital_status"] | null,"mobile_phone": string,"notes"?: string | null,"rg"?: string | null,"rg_issuer"?: string | null,"search_name"?: never,"status"?: Database["public"]['Enums']["driver_status"],"status_reason"?: string | null,"tenant_id"?: string,"updated_at"?: string,"updated_by"?: string | null,"whatsapp"?: string | null,"whatsapp_opt_out_at"?: string | null
                  }
                  Update: {
                    "address_city"?: string | null,"address_complement"?: string | null,"address_district"?: string | null,"address_number"?: string | null,"address_state"?: string | null,"address_street"?: string | null,"address_zip"?: string | null,"apps"?: (string)[],"birth_date"?: string,"cnh_category"?: string,"cnh_ear"?: boolean,"cnh_expiry_date"?: string,"cnh_number"?: string,"cpf"?: string,"created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"deleted_by"?: string | null,"email"?: string | null,"experience_years"?: number | null,"full_name"?: string,"id"?: string,"marital_status"?: Database["public"]['Enums']["marital_status"] | null,"mobile_phone"?: string,"notes"?: string | null,"rg"?: string | null,"rg_issuer"?: string | null,"search_name"?: never,"status"?: Database["public"]['Enums']["driver_status"],"status_reason"?: string | null,"tenant_id"?: string,"updated_at"?: string,"updated_by"?: string | null,"whatsapp"?: string | null,"whatsapp_opt_out_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "drivers_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "drivers_deleted_by_fkey"
      columns: ["deleted_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "drivers_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "drivers_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"expense_files": {
                  Row: {
                    "created_at": string,"expense_id": string,"file_name": string | null,"id": string,"kind": Database["public"]['Enums']["finance_file_kind"],"mime_type": string,"sha256": string | null,"size_bytes": number,"storage_path": string,"tenant_id": string,"thumb_path": string | null,"uploaded_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"expense_id": string,"file_name"?: string | null,"id"?: string,"kind": Database["public"]['Enums']["finance_file_kind"],"mime_type": string,"sha256"?: string | null,"size_bytes": number,"storage_path": string,"tenant_id"?: string,"thumb_path"?: string | null,"uploaded_by"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"expense_id"?: string,"file_name"?: string | null,"id"?: string,"kind"?: Database["public"]['Enums']["finance_file_kind"],"mime_type"?: string,"sha256"?: string | null,"size_bytes"?: number,"storage_path"?: string,"tenant_id"?: string,"thumb_path"?: string | null,"uploaded_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "expense_files_expense_id_fkey"
      columns: ["expense_id"]
isOneToOne: false
      referencedRelation: "expenses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "expense_files_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "expense_files_uploaded_by_fkey"
      columns: ["uploaded_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"expense_recurrences": {
                  Row: {
                    "amount": number,"category": Database["public"]['Enums']["expense_category"],"created_at": string,"created_by": string | null,"description": string,"end_date": string | null,"frequency": Database["public"]['Enums']["expense_frequency"],"id": string,"notes": string | null,"number": number,"payment_method": Database["public"]['Enums']["payment_method"] | null,"start_date": string,"supplier": string | null,"tenant_id": string,"updated_at": string,"updated_by": string | null,"vehicle_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"category": Database["public"]['Enums']["expense_category"],"created_at"?: string,"created_by"?: string | null,"description": string,"end_date"?: string | null,"frequency": Database["public"]['Enums']["expense_frequency"],"id"?: string,"notes"?: string | null,"number"?: number,"payment_method"?: Database["public"]['Enums']["payment_method"] | null,"start_date": string,"supplier"?: string | null,"tenant_id"?: string,"updated_at"?: string,"updated_by"?: string | null,"vehicle_id"?: string | null
                  }
                  Update: {
                    "amount"?: number,"category"?: Database["public"]['Enums']["expense_category"],"created_at"?: string,"created_by"?: string | null,"description"?: string,"end_date"?: string | null,"frequency"?: Database["public"]['Enums']["expense_frequency"],"id"?: string,"notes"?: string | null,"number"?: number,"payment_method"?: Database["public"]['Enums']["payment_method"] | null,"start_date"?: string,"supplier"?: string | null,"tenant_id"?: string,"updated_at"?: string,"updated_by"?: string | null,"vehicle_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "expense_recurrences_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "expense_recurrences_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "expense_recurrences_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "expense_recurrences_vehicle_id_fkey"
      columns: ["vehicle_id"]
isOneToOne: false
      referencedRelation: "vehicles"
      referencedColumns: ["id"]
    }
                  ]
                },"expenses": {
                  Row: {
                    "amount": number,"cancel_reason": string | null,"canceled_at": string | null,"category": Database["public"]['Enums']["expense_category"],"competence_date": string,"created_at": string,"created_by": string | null,"description": string,"due_date": string | null,"id": string,"notes": string | null,"number": number,"paid_on": string | null,"payment_method": Database["public"]['Enums']["payment_method"] | null,"recurrence_id": string | null,"status": Database["public"]['Enums']["payable_status"],"supplier": string | null,"tenant_id": string,"updated_at": string,"updated_by": string | null,"vehicle_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"cancel_reason"?: string | null,"canceled_at"?: string | null,"category": Database["public"]['Enums']["expense_category"],"competence_date": string,"created_at"?: string,"created_by"?: string | null,"description": string,"due_date"?: string | null,"id"?: string,"notes"?: string | null,"number"?: number,"paid_on"?: string | null,"payment_method"?: Database["public"]['Enums']["payment_method"] | null,"recurrence_id"?: string | null,"status"?: Database["public"]['Enums']["payable_status"],"supplier"?: string | null,"tenant_id"?: string,"updated_at"?: string,"updated_by"?: string | null,"vehicle_id"?: string | null
                  }
                  Update: {
                    "amount"?: number,"cancel_reason"?: string | null,"canceled_at"?: string | null,"category"?: Database["public"]['Enums']["expense_category"],"competence_date"?: string,"created_at"?: string,"created_by"?: string | null,"description"?: string,"due_date"?: string | null,"id"?: string,"notes"?: string | null,"number"?: number,"paid_on"?: string | null,"payment_method"?: Database["public"]['Enums']["payment_method"] | null,"recurrence_id"?: string | null,"status"?: Database["public"]['Enums']["payable_status"],"supplier"?: string | null,"tenant_id"?: string,"updated_at"?: string,"updated_by"?: string | null,"vehicle_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "expenses_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "expenses_recurrence_id_fkey"
      columns: ["recurrence_id"]
isOneToOne: false
      referencedRelation: "expense_recurrences"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "expenses_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "expenses_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "expenses_vehicle_id_fkey"
      columns: ["vehicle_id"]
isOneToOne: false
      referencedRelation: "vehicles"
      referencedColumns: ["id"]
    }
                  ]
                },"inspection_photos": {
                  Row: {
                    "caption": string | null,"created_at": string,"id": string,"inspection_id": string,"kind": Database["public"]['Enums']["inspection_photo_kind"],"mime_type": string,"sha256": string,"size_bytes": number,"storage_path": string,"tenant_id": string,"thumb_path": string | null,"uploaded_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "caption"?: string | null,"created_at"?: string,"id"?: string,"inspection_id": string,"kind": Database["public"]['Enums']["inspection_photo_kind"],"mime_type": string,"sha256": string,"size_bytes": number,"storage_path": string,"tenant_id"?: string,"thumb_path"?: string | null,"uploaded_by"?: string | null
                  }
                  Update: {
                    "caption"?: string | null,"created_at"?: string,"id"?: string,"inspection_id"?: string,"kind"?: Database["public"]['Enums']["inspection_photo_kind"],"mime_type"?: string,"sha256"?: string,"size_bytes"?: number,"storage_path"?: string,"tenant_id"?: string,"thumb_path"?: string | null,"uploaded_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "inspection_photos_inspection_id_fkey"
      columns: ["inspection_id"]
isOneToOne: false
      referencedRelation: "inspections"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inspection_photos_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inspection_photos_uploaded_by_fkey"
      columns: ["uploaded_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"inspections": {
                  Row: {
                    "accessories": (string)[],"cancel_reason": string | null,"canceled_at": string | null,"canceled_by": string | null,"checklist": NonNullable<Json>,"contract_id": string | null,"created_at": string,"created_by": string | null,"driver_id": string,"finished_at": string | null,"finished_by": string | null,"fuel_level": number | null,"general_condition": Database["public"]['Enums']["inspection_condition"] | null,"id": string,"kind": Database["public"]['Enums']["inspection_kind"],"notes": string | null,"number": number,"odometer_km": number | null,"performed_at": string,"rental_id": string,"status": Database["public"]['Enums']["inspection_status"],"tenant_id": string,"updated_at": string,"updated_by": string | null,"vehicle_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "accessories"?: (string)[],"cancel_reason"?: string | null,"canceled_at"?: string | null,"canceled_by"?: string | null,"checklist"?: NonNullable<Json>,"contract_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"driver_id": string,"finished_at"?: string | null,"finished_by"?: string | null,"fuel_level"?: number | null,"general_condition"?: Database["public"]['Enums']["inspection_condition"] | null,"id"?: string,"kind": Database["public"]['Enums']["inspection_kind"],"notes"?: string | null,"number"?: number,"odometer_km"?: number | null,"performed_at"?: string,"rental_id": string,"status"?: Database["public"]['Enums']["inspection_status"],"tenant_id"?: string,"updated_at"?: string,"updated_by"?: string | null,"vehicle_id": string
                  }
                  Update: {
                    "accessories"?: (string)[],"cancel_reason"?: string | null,"canceled_at"?: string | null,"canceled_by"?: string | null,"checklist"?: NonNullable<Json>,"contract_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"driver_id"?: string,"finished_at"?: string | null,"finished_by"?: string | null,"fuel_level"?: number | null,"general_condition"?: Database["public"]['Enums']["inspection_condition"] | null,"id"?: string,"kind"?: Database["public"]['Enums']["inspection_kind"],"notes"?: string | null,"number"?: number,"odometer_km"?: number | null,"performed_at"?: string,"rental_id"?: string,"status"?: Database["public"]['Enums']["inspection_status"],"tenant_id"?: string,"updated_at"?: string,"updated_by"?: string | null,"vehicle_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "inspections_canceled_by_fkey"
      columns: ["canceled_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inspections_contract_id_fkey"
      columns: ["contract_id"]
isOneToOne: false
      referencedRelation: "contracts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inspections_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inspections_driver_id_fkey"
      columns: ["driver_id"]
isOneToOne: false
      referencedRelation: "drivers"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inspections_finished_by_fkey"
      columns: ["finished_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inspections_rental_id_fkey"
      columns: ["rental_id"]
isOneToOne: false
      referencedRelation: "rental_deposits"
      referencedColumns: ["rental_id"]
    },{
      foreignKeyName: "inspections_rental_id_fkey"
      columns: ["rental_id"]
isOneToOne: false
      referencedRelation: "rentals"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inspections_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inspections_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inspections_vehicle_id_fkey"
      columns: ["vehicle_id"]
isOneToOne: false
      referencedRelation: "vehicles"
      referencedColumns: ["id"]
    }
                  ]
                },"listing_posts": {
                  Row: {
                    "attempts": number,"caption": string,"created_at": string,"error": string | null,"id": string,"image_path": string,"instagram_media_id": string | null,"listing_id": string,"permalink": string | null,"published_at": string | null,"requested_at": string,"requested_by": string | null,"review_note": string | null,"reviewed_at": string | null,"reviewed_by": string | null,"snapshot": NonNullable<Json>,"status": Database["public"]['Enums']["listing_post_status"],"tenant_id": string,"updated_at": string,"vehicle_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attempts"?: number,"caption": string,"created_at"?: string,"error"?: string | null,"id"?: string,"image_path": string,"instagram_media_id"?: string | null,"listing_id": string,"permalink"?: string | null,"published_at"?: string | null,"requested_at"?: string,"requested_by"?: string | null,"review_note"?: string | null,"reviewed_at"?: string | null,"reviewed_by"?: string | null,"snapshot": NonNullable<Json>,"status"?: Database["public"]['Enums']["listing_post_status"],"tenant_id"?: string,"updated_at"?: string,"vehicle_id": string
                  }
                  Update: {
                    "attempts"?: number,"caption"?: string,"created_at"?: string,"error"?: string | null,"id"?: string,"image_path"?: string,"instagram_media_id"?: string | null,"listing_id"?: string,"permalink"?: string | null,"published_at"?: string | null,"requested_at"?: string,"requested_by"?: string | null,"review_note"?: string | null,"reviewed_at"?: string | null,"reviewed_by"?: string | null,"snapshot"?: NonNullable<Json>,"status"?: Database["public"]['Enums']["listing_post_status"],"tenant_id"?: string,"updated_at"?: string,"vehicle_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "listing_posts_listing_id_fkey"
      columns: ["listing_id"]
isOneToOne: false
      referencedRelation: "vehicle_listings"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "listing_posts_requested_by_fkey"
      columns: ["requested_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "listing_posts_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "listing_posts_vehicle_id_fkey"
      columns: ["vehicle_id"]
isOneToOne: false
      referencedRelation: "vehicles"
      referencedColumns: ["id"]
    }
                  ]
                },"maintenance_categories": {
                  Row: {
                    "active": boolean,"created_at": string,"description": string | null,"id": string,"interval_km": number | null,"interval_months": number | null,"kind": Database["public"]['Enums']["maintenance_kind"],"name": string,"tenant_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"created_at"?: string,"description"?: string | null,"id"?: string,"interval_km"?: number | null,"interval_months"?: number | null,"kind": Database["public"]['Enums']["maintenance_kind"],"name": string,"tenant_id"?: string,"updated_at"?: string
                  }
                  Update: {
                    "active"?: boolean,"created_at"?: string,"description"?: string | null,"id"?: string,"interval_km"?: number | null,"interval_months"?: number | null,"kind"?: Database["public"]['Enums']["maintenance_kind"],"name"?: string,"tenant_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "maintenance_categories_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"maintenance_files": {
                  Row: {
                    "created_at": string,"file_name": string | null,"id": string,"kind": Database["public"]['Enums']["maintenance_file_kind"],"maintenance_id": string,"mime_type": string,"sha256": string | null,"size_bytes": number,"storage_path": string,"tenant_id": string,"thumb_path": string | null,"uploaded_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"file_name"?: string | null,"id"?: string,"kind": Database["public"]['Enums']["maintenance_file_kind"],"maintenance_id": string,"mime_type": string,"sha256"?: string | null,"size_bytes": number,"storage_path": string,"tenant_id"?: string,"thumb_path"?: string | null,"uploaded_by"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"file_name"?: string | null,"id"?: string,"kind"?: Database["public"]['Enums']["maintenance_file_kind"],"maintenance_id"?: string,"mime_type"?: string,"sha256"?: string | null,"size_bytes"?: number,"storage_path"?: string,"tenant_id"?: string,"thumb_path"?: string | null,"uploaded_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "maintenance_files_maintenance_id_fkey"
      columns: ["maintenance_id"]
isOneToOne: false
      referencedRelation: "maintenance_records"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "maintenance_files_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "maintenance_files_uploaded_by_fkey"
      columns: ["uploaded_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"maintenance_records": {
                  Row: {
                    "cancel_reason": string | null,"canceled_at": string | null,"category_id": string,"created_at": string,"created_by": string | null,"description": string,"due_date": string | null,"id": string,"kind": Database["public"]['Enums']["maintenance_kind"],"labor_amount": number,"notes": string | null,"number": number,"odometer_km": number | null,"paid_on": string | null,"parts_amount": number,"payment_method": Database["public"]['Enums']["payment_method"] | null,"payment_status": Database["public"]['Enums']["payable_status"],"planned_maintenance_id": string | null,"rental_id": string | null,"service_date": string,"supplier": string | null,"tenant_id": string,"total_amount": number | null,"updated_at": string,"updated_by": string | null,"vehicle_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "cancel_reason"?: string | null,"canceled_at"?: string | null,"category_id": string,"created_at"?: string,"created_by"?: string | null,"description": string,"due_date"?: string | null,"id"?: string,"kind": Database["public"]['Enums']["maintenance_kind"],"labor_amount"?: number,"notes"?: string | null,"number"?: number,"odometer_km"?: number | null,"paid_on"?: string | null,"parts_amount"?: number,"payment_method"?: Database["public"]['Enums']["payment_method"] | null,"payment_status"?: Database["public"]['Enums']["payable_status"],"planned_maintenance_id"?: string | null,"rental_id"?: string | null,"service_date": string,"supplier"?: string | null,"tenant_id"?: string,"total_amount"?: never,"updated_at"?: string,"updated_by"?: string | null,"vehicle_id": string
                  }
                  Update: {
                    "cancel_reason"?: string | null,"canceled_at"?: string | null,"category_id"?: string,"created_at"?: string,"created_by"?: string | null,"description"?: string,"due_date"?: string | null,"id"?: string,"kind"?: Database["public"]['Enums']["maintenance_kind"],"labor_amount"?: number,"notes"?: string | null,"number"?: number,"odometer_km"?: number | null,"paid_on"?: string | null,"parts_amount"?: number,"payment_method"?: Database["public"]['Enums']["payment_method"] | null,"payment_status"?: Database["public"]['Enums']["payable_status"],"planned_maintenance_id"?: string | null,"rental_id"?: string | null,"service_date"?: string,"supplier"?: string | null,"tenant_id"?: string,"total_amount"?: never,"updated_at"?: string,"updated_by"?: string | null,"vehicle_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "maintenance_records_category_id_fkey"
      columns: ["category_id"]
isOneToOne: false
      referencedRelation: "maintenance_categories"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "maintenance_records_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "maintenance_records_planned_maintenance_id_fkey"
      columns: ["planned_maintenance_id"]
isOneToOne: false
      referencedRelation: "planned_maintenances"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "maintenance_records_rental_id_fkey"
      columns: ["rental_id"]
isOneToOne: false
      referencedRelation: "rental_deposits"
      referencedColumns: ["rental_id"]
    },{
      foreignKeyName: "maintenance_records_rental_id_fkey"
      columns: ["rental_id"]
isOneToOne: false
      referencedRelation: "rentals"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "maintenance_records_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "maintenance_records_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "maintenance_records_vehicle_id_fkey"
      columns: ["vehicle_id"]
isOneToOne: false
      referencedRelation: "vehicles"
      referencedColumns: ["id"]
    }
                  ]
                },"message_automations": {
                  Row: {
                    "activated_at": string | null,"active": boolean,"created_at": string,"created_by": string | null,"hours_after": number,"id": string,"kind": string,"template_id": string,"tenant_id": string,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "activated_at"?: string | null,"active"?: boolean,"created_at"?: string,"created_by"?: string | null,"hours_after"?: number,"id"?: string,"kind": string,"template_id": string,"tenant_id"?: string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "activated_at"?: string | null,"active"?: boolean,"created_at"?: string,"created_by"?: string | null,"hours_after"?: number,"id"?: string,"kind"?: string,"template_id"?: string,"tenant_id"?: string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "message_automations_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "message_automations_template_id_fkey"
      columns: ["template_id"]
isOneToOne: false
      referencedRelation: "message_templates"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "message_automations_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "message_automations_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"message_dispatches": {
                  Row: {
                    "audience": Database["public"]['Enums']["message_audience"],"created_at": string,"created_by": string | null,"driver_ids": (string)[],"fixed_values": NonNullable<Json>,"id": string,"last_run_at": string | null,"next_run_at": string | null,"recurrence": Database["public"]['Enums']["message_recurrence"],"runs_count": number,"starts_at": string,"status": Database["public"]['Enums']["message_dispatch_status"],"template_id": string,"tenant_id": string,"title": string,"until_date": string | null,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "audience": Database["public"]['Enums']["message_audience"],"created_at"?: string,"created_by"?: string | null,"driver_ids"?: (string)[],"fixed_values"?: NonNullable<Json>,"id"?: string,"last_run_at"?: string | null,"next_run_at"?: string | null,"recurrence"?: Database["public"]['Enums']["message_recurrence"],"runs_count"?: number,"starts_at": string,"status"?: Database["public"]['Enums']["message_dispatch_status"],"template_id": string,"tenant_id"?: string,"title": string,"until_date"?: string | null,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "audience"?: Database["public"]['Enums']["message_audience"],"created_at"?: string,"created_by"?: string | null,"driver_ids"?: (string)[],"fixed_values"?: NonNullable<Json>,"id"?: string,"last_run_at"?: string | null,"next_run_at"?: string | null,"recurrence"?: Database["public"]['Enums']["message_recurrence"],"runs_count"?: number,"starts_at"?: string,"status"?: Database["public"]['Enums']["message_dispatch_status"],"template_id"?: string,"tenant_id"?: string,"title"?: string,"until_date"?: string | null,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "message_dispatches_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "message_dispatches_template_id_fkey"
      columns: ["template_id"]
isOneToOne: false
      referencedRelation: "message_templates"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "message_dispatches_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "message_dispatches_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"message_pix": {
                  Row: {
                    "amount": number | null,"charge_due": string | null,"charge_id": string | null,"code": string | null,"company": string | null,"created_at": string,"due_date": string | null,"expires_at": string,"label": string | null,"message_id": string,"note": string | null,"provider": string,"receivable_id": string | null,"tenant_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount"?: number | null,"charge_due"?: string | null,"charge_id"?: string | null,"code"?: string | null,"company"?: string | null,"created_at"?: string,"due_date"?: string | null,"expires_at"?: string,"label"?: string | null,"message_id": string,"note"?: string | null,"provider"?: string,"receivable_id"?: string | null,"tenant_id"?: string,"updated_at"?: string
                  }
                  Update: {
                    "amount"?: number | null,"charge_due"?: string | null,"charge_id"?: string | null,"code"?: string | null,"company"?: string | null,"created_at"?: string,"due_date"?: string | null,"expires_at"?: string,"label"?: string | null,"message_id"?: string,"note"?: string | null,"provider"?: string,"receivable_id"?: string | null,"tenant_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "message_pix_charge_id_fkey"
      columns: ["charge_id"]
isOneToOne: false
      referencedRelation: "receivable_charges"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "message_pix_message_id_fkey"
      columns: ["message_id"]
isOneToOne: true
      referencedRelation: "messages"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "message_pix_receivable_id_fkey"
      columns: ["receivable_id"]
isOneToOne: false
      referencedRelation: "receivables"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "message_pix_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"message_templates": {
                  Row: {
                    "active": boolean,"body": string,"category": string,"created_at": string,"created_by": string | null,"id": string,"label": string,"language": string,"meta_name": string,"pix_button": boolean | null,"tenant_id": string,"updated_at": string,"updated_by": string | null,"variables": NonNullable<Json>
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"body": string,"category"?: string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"label": string,"language"?: string,"meta_name": string,"pix_button"?: never,"tenant_id"?: string,"updated_at"?: string,"updated_by"?: string | null,"variables"?: NonNullable<Json>
                  }
                  Update: {
                    "active"?: boolean,"body"?: string,"category"?: string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"label"?: string,"language"?: string,"meta_name"?: string,"pix_button"?: never,"tenant_id"?: string,"updated_at"?: string,"updated_by"?: string | null,"variables"?: NonNullable<Json>
                  }
                  Relationships: [
                    {
      foreignKeyName: "message_templates_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "message_templates_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "message_templates_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"messages": {
                  Row: {
                    "attempts": number,"automation": string | null,"body": string,"created_at": string,"created_by": string | null,"delivered_at": string | null,"direction": Database["public"]['Enums']["message_direction"],"dispatch_id": string | null,"driver_id": string | null,"error": string | null,"failed_at": string | null,"id": string,"kind": string,"language": string | null,"params": NonNullable<Json>,"phone": string | null,"provider_message_id": string | null,"read_at": string | null,"receivable_id": string | null,"received_at": string | null,"scheduled_for": string | null,"sent_at": string | null,"status": Database["public"]['Enums']["message_status"],"template_id": string | null,"template_name": string | null,"tenant_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attempts"?: number,"automation"?: string | null,"body": string,"created_at"?: string,"created_by"?: string | null,"delivered_at"?: string | null,"direction": Database["public"]['Enums']["message_direction"],"dispatch_id"?: string | null,"driver_id"?: string | null,"error"?: string | null,"failed_at"?: string | null,"id"?: string,"kind": string,"language"?: string | null,"params"?: NonNullable<Json>,"phone"?: string | null,"provider_message_id"?: string | null,"read_at"?: string | null,"receivable_id"?: string | null,"received_at"?: string | null,"scheduled_for"?: string | null,"sent_at"?: string | null,"status": Database["public"]['Enums']["message_status"],"template_id"?: string | null,"template_name"?: string | null,"tenant_id"?: string,"updated_at"?: string
                  }
                  Update: {
                    "attempts"?: number,"automation"?: string | null,"body"?: string,"created_at"?: string,"created_by"?: string | null,"delivered_at"?: string | null,"direction"?: Database["public"]['Enums']["message_direction"],"dispatch_id"?: string | null,"driver_id"?: string | null,"error"?: string | null,"failed_at"?: string | null,"id"?: string,"kind"?: string,"language"?: string | null,"params"?: NonNullable<Json>,"phone"?: string | null,"provider_message_id"?: string | null,"read_at"?: string | null,"receivable_id"?: string | null,"received_at"?: string | null,"scheduled_for"?: string | null,"sent_at"?: string | null,"status"?: Database["public"]['Enums']["message_status"],"template_id"?: string | null,"template_name"?: string | null,"tenant_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "messages_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "messages_dispatch_id_fkey"
      columns: ["dispatch_id"]
isOneToOne: false
      referencedRelation: "message_dispatches"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "messages_driver_id_fkey"
      columns: ["driver_id"]
isOneToOne: false
      referencedRelation: "drivers"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "messages_receivable_id_fkey"
      columns: ["receivable_id"]
isOneToOne: false
      referencedRelation: "receivables"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "messages_template_id_fkey"
      columns: ["template_id"]
isOneToOne: false
      referencedRelation: "message_templates"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "messages_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"notifications": {
                  Row: {
                    "body": string | null,"created_at": string,"entity_id": string | null,"entity_table": string | null,"id": string,"kind": string,"link": string | null,"read_at": string | null,"tenant_id": string,"title": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "body"?: string | null,"created_at"?: string,"entity_id"?: string | null,"entity_table"?: string | null,"id"?: string,"kind": string,"link"?: string | null,"read_at"?: string | null,"tenant_id"?: string,"title": string,"user_id": string
                  }
                  Update: {
                    "body"?: string | null,"created_at"?: string,"entity_id"?: string | null,"entity_table"?: string | null,"id"?: string,"kind"?: string,"link"?: string | null,"read_at"?: string | null,"tenant_id"?: string,"title"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "notifications_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "notifications_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"payment_files": {
                  Row: {
                    "created_at": string,"file_name": string | null,"id": string,"kind": Database["public"]['Enums']["finance_file_kind"],"mime_type": string,"payment_id": string,"sha256": string | null,"size_bytes": number,"storage_path": string,"tenant_id": string,"thumb_path": string | null,"uploaded_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"file_name"?: string | null,"id"?: string,"kind": Database["public"]['Enums']["finance_file_kind"],"mime_type": string,"payment_id": string,"sha256"?: string | null,"size_bytes": number,"storage_path": string,"tenant_id"?: string,"thumb_path"?: string | null,"uploaded_by"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"file_name"?: string | null,"id"?: string,"kind"?: Database["public"]['Enums']["finance_file_kind"],"mime_type"?: string,"payment_id"?: string,"sha256"?: string | null,"size_bytes"?: number,"storage_path"?: string,"tenant_id"?: string,"thumb_path"?: string | null,"uploaded_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "payment_files_payment_id_fkey"
      columns: ["payment_id"]
isOneToOne: false
      referencedRelation: "payments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "payment_files_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "payment_files_uploaded_by_fkey"
      columns: ["uploaded_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"payments": {
                  Row: {
                    "amount": number,"created_at": string,"created_by": string | null,"driver_id": string,"id": string,"method": Database["public"]['Enums']["payment_method"],"notes": string | null,"paid_on": string,"receipt_number": number,"receivable_id": string,"reference": string | null,"rental_id": string,"reversal_reason": string | null,"reversed_at": string | null,"reversed_by": string | null,"tenant_id": string,"updated_at": string,"vehicle_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"created_at"?: string,"created_by"?: string | null,"driver_id": string,"id"?: string,"method": Database["public"]['Enums']["payment_method"],"notes"?: string | null,"paid_on": string,"receipt_number"?: number,"receivable_id": string,"reference"?: string | null,"rental_id": string,"reversal_reason"?: string | null,"reversed_at"?: string | null,"reversed_by"?: string | null,"tenant_id"?: string,"updated_at"?: string,"vehicle_id": string
                  }
                  Update: {
                    "amount"?: number,"created_at"?: string,"created_by"?: string | null,"driver_id"?: string,"id"?: string,"method"?: Database["public"]['Enums']["payment_method"],"notes"?: string | null,"paid_on"?: string,"receipt_number"?: number,"receivable_id"?: string,"reference"?: string | null,"rental_id"?: string,"reversal_reason"?: string | null,"reversed_at"?: string | null,"reversed_by"?: string | null,"tenant_id"?: string,"updated_at"?: string,"vehicle_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "payments_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "payments_driver_id_fkey"
      columns: ["driver_id"]
isOneToOne: false
      referencedRelation: "drivers"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "payments_receivable_id_fkey"
      columns: ["receivable_id"]
isOneToOne: false
      referencedRelation: "receivables"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "payments_rental_id_fkey"
      columns: ["rental_id"]
isOneToOne: false
      referencedRelation: "rental_deposits"
      referencedColumns: ["rental_id"]
    },{
      foreignKeyName: "payments_rental_id_fkey"
      columns: ["rental_id"]
isOneToOne: false
      referencedRelation: "rentals"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "payments_reversed_by_fkey"
      columns: ["reversed_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "payments_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "payments_vehicle_id_fkey"
      columns: ["vehicle_id"]
isOneToOne: false
      referencedRelation: "vehicles"
      referencedColumns: ["id"]
    }
                  ]
                },"planned_maintenances": {
                  Row: {
                    "cancel_reason": string | null,"canceled_at": string | null,"category_id": string,"created_at": string,"created_by": string | null,"description": string,"estimated_amount": number,"id": string,"kind": Database["public"]['Enums']["maintenance_kind"],"notes": string | null,"number": number,"planned_date": string,"planned_km": number | null,"realized_at": string | null,"status": Database["public"]['Enums']["planned_maintenance_status"],"supplier": string | null,"tenant_id": string,"updated_at": string,"updated_by": string | null,"vehicle_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "cancel_reason"?: string | null,"canceled_at"?: string | null,"category_id": string,"created_at"?: string,"created_by"?: string | null,"description": string,"estimated_amount"?: number,"id"?: string,"kind": Database["public"]['Enums']["maintenance_kind"],"notes"?: string | null,"number"?: number,"planned_date": string,"planned_km"?: number | null,"realized_at"?: string | null,"status"?: Database["public"]['Enums']["planned_maintenance_status"],"supplier"?: string | null,"tenant_id"?: string,"updated_at"?: string,"updated_by"?: string | null,"vehicle_id": string
                  }
                  Update: {
                    "cancel_reason"?: string | null,"canceled_at"?: string | null,"category_id"?: string,"created_at"?: string,"created_by"?: string | null,"description"?: string,"estimated_amount"?: number,"id"?: string,"kind"?: Database["public"]['Enums']["maintenance_kind"],"notes"?: string | null,"number"?: number,"planned_date"?: string,"planned_km"?: number | null,"realized_at"?: string | null,"status"?: Database["public"]['Enums']["planned_maintenance_status"],"supplier"?: string | null,"tenant_id"?: string,"updated_at"?: string,"updated_by"?: string | null,"vehicle_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "planned_maintenances_category_id_fkey"
      columns: ["category_id"]
isOneToOne: false
      referencedRelation: "maintenance_categories"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "planned_maintenances_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "planned_maintenances_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "planned_maintenances_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "planned_maintenances_vehicle_id_fkey"
      columns: ["vehicle_id"]
isOneToOne: false
      referencedRelation: "vehicles"
      referencedColumns: ["id"]
    }
                  ]
                },"platform_admins": {
                  Row: {
                    "created_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"platform_settings": {
                  Row: {
                    "charge_days_before": number,"contact_email": string | null,"contact_whatsapp": string | null,"grace_days": number,"id": number,"payment_instructions": string | null,"price_per_vehicle": number,"trial_days": number,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "charge_days_before"?: number,"contact_email"?: string | null,"contact_whatsapp"?: string | null,"grace_days"?: number,"id"?: number,"payment_instructions"?: string | null,"price_per_vehicle"?: number,"trial_days"?: number,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "charge_days_before"?: number,"contact_email"?: string | null,"contact_whatsapp"?: string | null,"grace_days"?: number,"id"?: number,"payment_instructions"?: string | null,"price_per_vehicle"?: number,"trial_days"?: number,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"profiles": {
                  Row: {
                    "active": boolean,"avatar_path": string | null,"created_at": string,"email": string,"full_name": string,"id": string,"phone": string | null,"role": Database["public"]['Enums']["app_role"],"tenant_id": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"avatar_path"?: string | null,"created_at"?: string,"email": string,"full_name": string,"id": string,"phone"?: string | null,"role"?: Database["public"]['Enums']["app_role"],"tenant_id"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "active"?: boolean,"avatar_path"?: string | null,"created_at"?: string,"email"?: string,"full_name"?: string,"id"?: string,"phone"?: string | null,"role"?: Database["public"]['Enums']["app_role"],"tenant_id"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "profiles_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"receivable_adjustments": {
                  Row: {
                    "adjusted_on": string,"amount": number,"created_at": string,"created_by": string | null,"id": string,"kind": Database["public"]['Enums']["adjustment_kind"],"payment_id": string | null,"reason": string,"receivable_id": string,"reversal_reason": string | null,"reversed_at": string | null,"reversed_by": string | null,"tenant_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "adjusted_on": string,"amount": number,"created_at"?: string,"created_by"?: string | null,"id"?: string,"kind": Database["public"]['Enums']["adjustment_kind"],"payment_id"?: string | null,"reason": string,"receivable_id": string,"reversal_reason"?: string | null,"reversed_at"?: string | null,"reversed_by"?: string | null,"tenant_id"?: string,"updated_at"?: string
                  }
                  Update: {
                    "adjusted_on"?: string,"amount"?: number,"created_at"?: string,"created_by"?: string | null,"id"?: string,"kind"?: Database["public"]['Enums']["adjustment_kind"],"payment_id"?: string | null,"reason"?: string,"receivable_id"?: string,"reversal_reason"?: string | null,"reversed_at"?: string | null,"reversed_by"?: string | null,"tenant_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "receivable_adjustments_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "receivable_adjustments_payment_id_fkey"
      columns: ["payment_id"]
isOneToOne: false
      referencedRelation: "payments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "receivable_adjustments_receivable_id_fkey"
      columns: ["receivable_id"]
isOneToOne: false
      referencedRelation: "receivables"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "receivable_adjustments_reversed_by_fkey"
      columns: ["reversed_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "receivable_adjustments_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"receivable_charges": {
                  Row: {
                    "cancel_attempts": number,"cancel_error": string | null,"cancel_requested_at": string | null,"created_at": string,"driver_id": string | null,"due_date": string,"environment": string,"external_id": string | null,"id": string,"invoice_url": string | null,"note": string | null,"paid_amount": number | null,"paid_at": string | null,"payment_id": string | null,"pix_expires_at": string | null,"pix_payload": string | null,"provider": string,"receivable_id": string | null,"status": string,"tenant_id": string,"updated_at": string,"value": number
                  }
                  ComputedFields: never
                  Insert: {
                    "cancel_attempts"?: number,"cancel_error"?: string | null,"cancel_requested_at"?: string | null,"created_at"?: string,"driver_id"?: string | null,"due_date": string,"environment": string,"external_id"?: string | null,"id"?: string,"invoice_url"?: string | null,"note"?: string | null,"paid_amount"?: number | null,"paid_at"?: string | null,"payment_id"?: string | null,"pix_expires_at"?: string | null,"pix_payload"?: string | null,"provider"?: string,"receivable_id"?: string | null,"status"?: string,"tenant_id"?: string,"updated_at"?: string,"value": number
                  }
                  Update: {
                    "cancel_attempts"?: number,"cancel_error"?: string | null,"cancel_requested_at"?: string | null,"created_at"?: string,"driver_id"?: string | null,"due_date"?: string,"environment"?: string,"external_id"?: string | null,"id"?: string,"invoice_url"?: string | null,"note"?: string | null,"paid_amount"?: number | null,"paid_at"?: string | null,"payment_id"?: string | null,"pix_expires_at"?: string | null,"pix_payload"?: string | null,"provider"?: string,"receivable_id"?: string | null,"status"?: string,"tenant_id"?: string,"updated_at"?: string,"value"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "receivable_charges_driver_id_fkey"
      columns: ["driver_id"]
isOneToOne: false
      referencedRelation: "drivers"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "receivable_charges_payment_id_fkey"
      columns: ["payment_id"]
isOneToOne: false
      referencedRelation: "payments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "receivable_charges_receivable_id_fkey"
      columns: ["receivable_id"]
isOneToOne: false
      referencedRelation: "receivables"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "receivable_charges_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"receivables": {
                  Row: {
                    "amount_paid": number,"balance_amount": number | null,"base_amount": number,"base_discount": number,"base_fee": number,"canceled_at": string | null,"canceled_reason": string | null,"created_at": string,"days": number,"description": string | null,"discount_amount": number | null,"driver_id": string,"due_date": string,"extra_discount": number,"fee_amount": number | null,"id": string,"installment_number": number,"kind": Database["public"]['Enums']["receivable_kind"],"original_amount": number | null,"paid_at": string | null,"period_days": number,"period_end": string | null,"period_start": string | null,"principal_amount": number | null,"rental_id": string,"status": Database["public"]['Enums']["receivable_status"],"surcharge_amount": number,"tenant_id": string,"updated_amount": number | null,"updated_at": string,"vehicle_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_paid"?: number,"balance_amount"?: never,"base_amount": number,"base_discount"?: number,"base_fee"?: number,"canceled_at"?: string | null,"canceled_reason"?: string | null,"created_at"?: string,"days": number,"description"?: string | null,"discount_amount"?: never,"driver_id": string,"due_date": string,"extra_discount"?: number,"fee_amount"?: never,"id"?: string,"installment_number": number,"kind"?: Database["public"]['Enums']["receivable_kind"],"original_amount"?: never,"paid_at"?: string | null,"period_days": number,"period_end"?: string | null,"period_start"?: string | null,"principal_amount"?: never,"rental_id": string,"status"?: Database["public"]['Enums']["receivable_status"],"surcharge_amount"?: number,"tenant_id"?: string,"updated_amount"?: never,"updated_at"?: string,"vehicle_id": string
                  }
                  Update: {
                    "amount_paid"?: number,"balance_amount"?: never,"base_amount"?: number,"base_discount"?: number,"base_fee"?: number,"canceled_at"?: string | null,"canceled_reason"?: string | null,"created_at"?: string,"days"?: number,"description"?: string | null,"discount_amount"?: never,"driver_id"?: string,"due_date"?: string,"extra_discount"?: number,"fee_amount"?: never,"id"?: string,"installment_number"?: number,"kind"?: Database["public"]['Enums']["receivable_kind"],"original_amount"?: never,"paid_at"?: string | null,"period_days"?: number,"period_end"?: string | null,"period_start"?: string | null,"principal_amount"?: never,"rental_id"?: string,"status"?: Database["public"]['Enums']["receivable_status"],"surcharge_amount"?: number,"tenant_id"?: string,"updated_amount"?: never,"updated_at"?: string,"vehicle_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "receivables_driver_id_fkey"
      columns: ["driver_id"]
isOneToOne: false
      referencedRelation: "drivers"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "receivables_rental_id_fkey"
      columns: ["rental_id"]
isOneToOne: false
      referencedRelation: "rental_deposits"
      referencedColumns: ["rental_id"]
    },{
      foreignKeyName: "receivables_rental_id_fkey"
      columns: ["rental_id"]
isOneToOne: false
      referencedRelation: "rentals"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "receivables_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "receivables_vehicle_id_fkey"
      columns: ["vehicle_id"]
isOneToOne: false
      referencedRelation: "vehicles"
      referencedColumns: ["id"]
    }
                  ]
                },"rental_events": {
                  Row: {
                    "actor_id": string | null,"data": Json | null,"description": string,"id": string,"kind": Database["public"]['Enums']["rental_event_kind"],"occurred_at": string,"rental_id": string,"tenant_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "actor_id"?: string | null,"data"?: Json | null,"description": string,"id"?: string,"kind": Database["public"]['Enums']["rental_event_kind"],"occurred_at"?: string,"rental_id": string,"tenant_id"?: string
                  }
                  Update: {
                    "actor_id"?: string | null,"data"?: Json | null,"description"?: string,"id"?: string,"kind"?: Database["public"]['Enums']["rental_event_kind"],"occurred_at"?: string,"rental_id"?: string,"tenant_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "rental_events_actor_id_fkey"
      columns: ["actor_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "rental_events_rental_id_fkey"
      columns: ["rental_id"]
isOneToOne: false
      referencedRelation: "rental_deposits"
      referencedColumns: ["rental_id"]
    },{
      foreignKeyName: "rental_events_rental_id_fkey"
      columns: ["rental_id"]
isOneToOne: false
      referencedRelation: "rentals"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "rental_events_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"rental_simulations": {
                  Row: {
                    "app_category": string,"benchmark_rate": number,"created_at": string,"created_by": string | null,"depreciation_annual_pct": number,"fipe_code": string | null,"fipe_reference": string | null,"fipe_value": number,"id": string,"idle_days_month": number,"insurance_annual": number,"ipva_annual": number,"licensing_annual": number,"model_year": number,"notes": string | null,"number": number,"oil_annual": number,"other_costs": NonNullable<Json>,"purchase_price": number,"suspension_annual": number,"tenant_id": string,"tires_annual": number,"tracker_annual": number,"updated_at": string,"updated_by": string | null,"vehicle_model": string,"vehicle_type_id": string,"weekly_rent": number
                  }
                  ComputedFields: never
                  Insert: {
                    "app_category": string,"benchmark_rate"?: number,"created_at"?: string,"created_by"?: string | null,"depreciation_annual_pct"?: number,"fipe_code"?: string | null,"fipe_reference"?: string | null,"fipe_value": number,"id"?: string,"idle_days_month"?: number,"insurance_annual"?: number,"ipva_annual"?: number,"licensing_annual"?: number,"model_year": number,"notes"?: string | null,"number"?: number,"oil_annual"?: number,"other_costs"?: NonNullable<Json>,"purchase_price": number,"suspension_annual"?: number,"tenant_id"?: string,"tires_annual"?: number,"tracker_annual"?: number,"updated_at"?: string,"updated_by"?: string | null,"vehicle_model": string,"vehicle_type_id"?: string,"weekly_rent": number
                  }
                  Update: {
                    "app_category"?: string,"benchmark_rate"?: number,"created_at"?: string,"created_by"?: string | null,"depreciation_annual_pct"?: number,"fipe_code"?: string | null,"fipe_reference"?: string | null,"fipe_value"?: number,"id"?: string,"idle_days_month"?: number,"insurance_annual"?: number,"ipva_annual"?: number,"licensing_annual"?: number,"model_year"?: number,"notes"?: string | null,"number"?: number,"oil_annual"?: number,"other_costs"?: NonNullable<Json>,"purchase_price"?: number,"suspension_annual"?: number,"tenant_id"?: string,"tires_annual"?: number,"tracker_annual"?: number,"updated_at"?: string,"updated_by"?: string | null,"vehicle_model"?: string,"vehicle_type_id"?: string,"weekly_rent"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "rental_simulations_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "rental_simulations_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "rental_simulations_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "rental_simulations_vehicle_type_id_fkey"
      columns: ["vehicle_type_id"]
isOneToOne: false
      referencedRelation: "rental_simulation_type_summary"
      referencedColumns: ["vehicle_type_id"]
    },{
      foreignKeyName: "rental_simulations_vehicle_type_id_fkey"
      columns: ["vehicle_type_id"]
isOneToOne: false
      referencedRelation: "vehicle_types"
      referencedColumns: ["id"]
    }
                  ]
                },"rental_vehicles": {
                  Row: {
                    "created_at": string,"end_date": string | null,"id": string,"notes": string | null,"odometer_end": number | null,"odometer_start": number,"rental_id": string,"start_date": string,"tenant_id": string,"vehicle_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"end_date"?: string | null,"id"?: string,"notes"?: string | null,"odometer_end"?: number | null,"odometer_start": number,"rental_id": string,"start_date": string,"tenant_id"?: string,"vehicle_id": string
                  }
                  Update: {
                    "created_at"?: string,"end_date"?: string | null,"id"?: string,"notes"?: string | null,"odometer_end"?: number | null,"odometer_start"?: number,"rental_id"?: string,"start_date"?: string,"tenant_id"?: string,"vehicle_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "rental_vehicles_rental_id_fkey"
      columns: ["rental_id"]
isOneToOne: false
      referencedRelation: "rental_deposits"
      referencedColumns: ["rental_id"]
    },{
      foreignKeyName: "rental_vehicles_rental_id_fkey"
      columns: ["rental_id"]
isOneToOne: false
      referencedRelation: "rentals"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "rental_vehicles_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "rental_vehicles_vehicle_id_fkey"
      columns: ["vehicle_id"]
isOneToOne: false
      referencedRelation: "vehicles"
      referencedColumns: ["id"]
    }
                  ]
                },"rentals": {
                  Row: {
                    "actual_end_date": string | null,"allow_concurrent": boolean,"billing_anchor_date": string,"billing_period": Database["public"]['Enums']["billing_period"],"contract_kind": Database["public"]['Enums']["contract_kind"],"created_at": string,"created_by": string | null,"deposit_amount": number,"discount_amount": number,"driver_id": string,"excess_km_fee": number | null,"expected_end_date": string,"fee_amount": number,"fee_description": string | null,"first_due_date": string,"fuel_policy": string | null,"id": string,"insurance_terms": string | null,"km_limit": number | null,"late_fine_percent": number | null,"late_interest_percent": number | null,"maintenance_policy": string | null,"notes": string | null,"number": number,"payment_method": Database["public"]['Enums']["payment_method"] | null,"rent_amount": number,"start_date": string,"status": Database["public"]['Enums']["rental_status"],"status_reason": string | null,"tenant_id": string,"updated_at": string,"updated_by": string | null,"vehicle_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "actual_end_date"?: string | null,"allow_concurrent"?: boolean,"billing_anchor_date"?: string,"billing_period": Database["public"]['Enums']["billing_period"],"contract_kind"?: Database["public"]['Enums']["contract_kind"],"created_at"?: string,"created_by"?: string | null,"deposit_amount"?: number,"discount_amount"?: number,"driver_id": string,"excess_km_fee"?: number | null,"expected_end_date": string,"fee_amount"?: number,"fee_description"?: string | null,"first_due_date": string,"fuel_policy"?: string | null,"id"?: string,"insurance_terms"?: string | null,"km_limit"?: number | null,"late_fine_percent"?: number | null,"late_interest_percent"?: number | null,"maintenance_policy"?: string | null,"notes"?: string | null,"number"?: number,"payment_method"?: Database["public"]['Enums']["payment_method"] | null,"rent_amount": number,"start_date": string,"status"?: Database["public"]['Enums']["rental_status"],"status_reason"?: string | null,"tenant_id"?: string,"updated_at"?: string,"updated_by"?: string | null,"vehicle_id": string
                  }
                  Update: {
                    "actual_end_date"?: string | null,"allow_concurrent"?: boolean,"billing_anchor_date"?: string,"billing_period"?: Database["public"]['Enums']["billing_period"],"contract_kind"?: Database["public"]['Enums']["contract_kind"],"created_at"?: string,"created_by"?: string | null,"deposit_amount"?: number,"discount_amount"?: number,"driver_id"?: string,"excess_km_fee"?: number | null,"expected_end_date"?: string,"fee_amount"?: number,"fee_description"?: string | null,"first_due_date"?: string,"fuel_policy"?: string | null,"id"?: string,"insurance_terms"?: string | null,"km_limit"?: number | null,"late_fine_percent"?: number | null,"late_interest_percent"?: number | null,"maintenance_policy"?: string | null,"notes"?: string | null,"number"?: number,"payment_method"?: Database["public"]['Enums']["payment_method"] | null,"rent_amount"?: number,"start_date"?: string,"status"?: Database["public"]['Enums']["rental_status"],"status_reason"?: string | null,"tenant_id"?: string,"updated_at"?: string,"updated_by"?: string | null,"vehicle_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "rentals_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "rentals_driver_id_fkey"
      columns: ["driver_id"]
isOneToOne: false
      referencedRelation: "drivers"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "rentals_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "rentals_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "rentals_vehicle_id_fkey"
      columns: ["vehicle_id"]
isOneToOne: false
      referencedRelation: "vehicles"
      referencedColumns: ["id"]
    }
                  ]
                },"tenant_asaas_accounts": {
                  Row: {
                    "account_document": string | null,"account_name": string | null,"active": boolean,"api_key_secret": string | null,"connected_at": string | null,"connected_by": string | null,"created_at": string,"environment": string,"key_hint": string | null,"last_event_at": string | null,"pix_key_ok": boolean,"tenant_id": string,"updated_at": string,"wallet_id": string | null,"webhook_id": string | null,"webhook_token_hash": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "account_document"?: string | null,"account_name"?: string | null,"active"?: boolean,"api_key_secret"?: string | null,"connected_at"?: string | null,"connected_by"?: string | null,"created_at"?: string,"environment": string,"key_hint"?: string | null,"last_event_at"?: string | null,"pix_key_ok"?: boolean,"tenant_id"?: string,"updated_at"?: string,"wallet_id"?: string | null,"webhook_id"?: string | null,"webhook_token_hash"?: string | null
                  }
                  Update: {
                    "account_document"?: string | null,"account_name"?: string | null,"active"?: boolean,"api_key_secret"?: string | null,"connected_at"?: string | null,"connected_by"?: string | null,"created_at"?: string,"environment"?: string,"key_hint"?: string | null,"last_event_at"?: string | null,"pix_key_ok"?: boolean,"tenant_id"?: string,"updated_at"?: string,"wallet_id"?: string | null,"webhook_id"?: string | null,"webhook_token_hash"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "tenant_asaas_accounts_connected_by_fkey"
      columns: ["connected_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tenant_asaas_accounts_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: true
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"tenant_charges": {
                  Row: {
                    "amount": number,"bank_slip_url": string | null,"billing_type": string | null,"created_at": string,"due_date": string,"error": string | null,"external_id": string | null,"id": string,"invoice_url": string | null,"net_amount": number | null,"paid_on": string | null,"payment_id": string | null,"price_per_vehicle": number,"provider": string,"status": string,"tenant_id": string,"updated_at": string,"vehicles": number
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"bank_slip_url"?: string | null,"billing_type"?: string | null,"created_at"?: string,"due_date": string,"error"?: string | null,"external_id"?: string | null,"id"?: string,"invoice_url"?: string | null,"net_amount"?: number | null,"paid_on"?: string | null,"payment_id"?: string | null,"price_per_vehicle": number,"provider"?: string,"status"?: string,"tenant_id": string,"updated_at"?: string,"vehicles": number
                  }
                  Update: {
                    "amount"?: number,"bank_slip_url"?: string | null,"billing_type"?: string | null,"created_at"?: string,"due_date"?: string,"error"?: string | null,"external_id"?: string | null,"id"?: string,"invoice_url"?: string | null,"net_amount"?: number | null,"paid_on"?: string | null,"payment_id"?: string | null,"price_per_vehicle"?: number,"provider"?: string,"status"?: string,"tenant_id"?: string,"updated_at"?: string,"vehicles"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "tenant_charges_payment_id_fkey"
      columns: ["payment_id"]
isOneToOne: false
      referencedRelation: "tenant_payments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tenant_charges_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"tenant_emails": {
                  Row: {
                    "attempts": number,"created_at": string,"error": string | null,"id": string,"kind": string,"provider_id": string | null,"recipients": (string)[],"ref": string,"sent_at": string | null,"status": string,"tenant_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attempts"?: number,"created_at"?: string,"error"?: string | null,"id"?: string,"kind": string,"provider_id"?: string | null,"recipients"?: (string)[],"ref": string,"sent_at"?: string | null,"status"?: string,"tenant_id": string,"updated_at"?: string
                  }
                  Update: {
                    "attempts"?: number,"created_at"?: string,"error"?: string | null,"id"?: string,"kind"?: string,"provider_id"?: string | null,"recipients"?: (string)[],"ref"?: string,"sent_at"?: string | null,"status"?: string,"tenant_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "tenant_emails_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"tenant_payments": {
                  Row: {
                    "amount": number,"created_at": string,"created_by": string | null,"id": string,"method": string,"months": number,"notes": string | null,"paid_on": string,"period_end": string,"period_start": string,"reversal_reason": string | null,"reversed_at": string | null,"reversed_by": string | null,"tenant_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"created_at"?: string,"created_by"?: string | null,"id"?: string,"method"?: string,"months": number,"notes"?: string | null,"paid_on": string,"period_end": string,"period_start": string,"reversal_reason"?: string | null,"reversed_at"?: string | null,"reversed_by"?: string | null,"tenant_id": string
                  }
                  Update: {
                    "amount"?: number,"created_at"?: string,"created_by"?: string | null,"id"?: string,"method"?: string,"months"?: number,"notes"?: string | null,"paid_on"?: string,"period_end"?: string,"period_start"?: string,"reversal_reason"?: string | null,"reversed_at"?: string | null,"reversed_by"?: string | null,"tenant_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "tenant_payments_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"tenants": {
                  Row: {
                    "asaas_customer_id": string | null,"billing_exempt": boolean,"created_at": string,"id": string,"name": string,"notes": string | null,"owner_email": string | null,"owner_id": string | null,"paid_until": string | null,"price_per_vehicle": number | null,"signup_source": string,"suspended_at": string | null,"suspended_reason": string | null,"trial_ends_at": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "asaas_customer_id"?: string | null,"billing_exempt"?: boolean,"created_at"?: string,"id"?: string,"name": string,"notes"?: string | null,"owner_email"?: string | null,"owner_id"?: string | null,"paid_until"?: string | null,"price_per_vehicle"?: number | null,"signup_source"?: string,"suspended_at"?: string | null,"suspended_reason"?: string | null,"trial_ends_at"?: string,"updated_at"?: string
                  }
                  Update: {
                    "asaas_customer_id"?: string | null,"billing_exempt"?: boolean,"created_at"?: string,"id"?: string,"name"?: string,"notes"?: string | null,"owner_email"?: string | null,"owner_id"?: string | null,"paid_until"?: string | null,"price_per_vehicle"?: number | null,"signup_source"?: string,"suspended_at"?: string | null,"suspended_reason"?: string | null,"trial_ends_at"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"vehicle_documents": {
                  Row: {
                    "created_at": string,"file_name": string | null,"id": string,"kind": Database["public"]['Enums']["vehicle_document_kind"],"mime_type": string,"sha256": string | null,"size_bytes": number,"storage_path": string,"tenant_id": string,"thumb_path": string | null,"uploaded_by": string | null,"vehicle_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"file_name"?: string | null,"id"?: string,"kind": Database["public"]['Enums']["vehicle_document_kind"],"mime_type": string,"sha256"?: string | null,"size_bytes": number,"storage_path": string,"tenant_id"?: string,"thumb_path"?: string | null,"uploaded_by"?: string | null,"vehicle_id": string
                  }
                  Update: {
                    "created_at"?: string,"file_name"?: string | null,"id"?: string,"kind"?: Database["public"]['Enums']["vehicle_document_kind"],"mime_type"?: string,"sha256"?: string | null,"size_bytes"?: number,"storage_path"?: string,"tenant_id"?: string,"thumb_path"?: string | null,"uploaded_by"?: string | null,"vehicle_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "vehicle_documents_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "vehicle_documents_uploaded_by_fkey"
      columns: ["uploaded_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "vehicle_documents_vehicle_id_fkey"
      columns: ["vehicle_id"]
isOneToOne: false
      referencedRelation: "vehicles"
      referencedColumns: ["id"]
    }
                  ]
                },"vehicle_listings": {
                  Row: {
                    "active": boolean,"created_at": string,"created_by": string | null,"deposit_amount": number,"deposit_installment_amount": number | null,"deposit_installments": number,"id": string,"insurance_by": Database["public"]['Enums']["cost_responsibility"],"maintenance_by": Database["public"]['Enums']["cost_responsibility"],"notes": string | null,"public_code": string,"tenant_id": string,"updated_at": string,"updated_by": string | null,"vehicle_id": string,"weekly_price": number
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"created_at"?: string,"created_by"?: string | null,"deposit_amount"?: number,"deposit_installment_amount"?: never,"deposit_installments"?: number,"id"?: string,"insurance_by": Database["public"]['Enums']["cost_responsibility"],"maintenance_by": Database["public"]['Enums']["cost_responsibility"],"notes"?: string | null,"public_code"?: string,"tenant_id"?: string,"updated_at"?: string,"updated_by"?: string | null,"vehicle_id": string,"weekly_price": number
                  }
                  Update: {
                    "active"?: boolean,"created_at"?: string,"created_by"?: string | null,"deposit_amount"?: number,"deposit_installment_amount"?: never,"deposit_installments"?: number,"id"?: string,"insurance_by"?: Database["public"]['Enums']["cost_responsibility"],"maintenance_by"?: Database["public"]['Enums']["cost_responsibility"],"notes"?: string | null,"public_code"?: string,"tenant_id"?: string,"updated_at"?: string,"updated_by"?: string | null,"vehicle_id"?: string,"weekly_price"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "vehicle_listings_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "vehicle_listings_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "vehicle_listings_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "vehicle_listings_vehicle_id_fkey"
      columns: ["vehicle_id"]
isOneToOne: false
      referencedRelation: "vehicles"
      referencedColumns: ["id"]
    }
                  ]
                },"vehicle_photos": {
                  Row: {
                    "caption": string | null,"created_at": string,"id": string,"kind": Database["public"]['Enums']["vehicle_photo_kind"],"mime_type": string,"sha256": string | null,"size_bytes": number,"storage_path": string,"tenant_id": string,"thumb_path": string | null,"uploaded_by": string | null,"vehicle_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "caption"?: string | null,"created_at"?: string,"id"?: string,"kind": Database["public"]['Enums']["vehicle_photo_kind"],"mime_type": string,"sha256"?: string | null,"size_bytes": number,"storage_path": string,"tenant_id"?: string,"thumb_path"?: string | null,"uploaded_by"?: string | null,"vehicle_id": string
                  }
                  Update: {
                    "caption"?: string | null,"created_at"?: string,"id"?: string,"kind"?: Database["public"]['Enums']["vehicle_photo_kind"],"mime_type"?: string,"sha256"?: string | null,"size_bytes"?: number,"storage_path"?: string,"tenant_id"?: string,"thumb_path"?: string | null,"uploaded_by"?: string | null,"vehicle_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "vehicle_photos_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "vehicle_photos_uploaded_by_fkey"
      columns: ["uploaded_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "vehicle_photos_vehicle_id_fkey"
      columns: ["vehicle_id"]
isOneToOne: false
      referencedRelation: "vehicles"
      referencedColumns: ["id"]
    }
                  ]
                },"vehicle_types": {
                  Row: {
                    "active": boolean,"base_kind": Database["public"]['Enums']["vehicle_base_kind"],"created_at": string,"description": string | null,"id": string,"name": string,"sort_order": number,"tenant_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"base_kind"?: Database["public"]['Enums']["vehicle_base_kind"],"created_at"?: string,"description"?: string | null,"id"?: string,"name": string,"sort_order"?: number,"tenant_id"?: string,"updated_at"?: string
                  }
                  Update: {
                    "active"?: boolean,"base_kind"?: Database["public"]['Enums']["vehicle_base_kind"],"created_at"?: string,"description"?: string | null,"id"?: string,"name"?: string,"sort_order"?: number,"tenant_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "vehicle_types_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"vehicles": {
                  Row: {
                    "acquisition_date": string | null,"acquisition_notes": string | null,"acquisition_type": Database["public"]['Enums']["acquisition_type"] | null,"acquisition_value": number | null,"brand": string,"chassis": string | null,"color": string,"created_at": string,"created_by": string | null,"deleted_at": string | null,"deleted_by": string | null,"engine": string | null,"fuel": Database["public"]['Enums']["fuel_type"],"has_insurance": boolean,"id": string,"insurance_due_date": string | null,"insurance_policy_number": string | null,"insurer": string | null,"ipva_due_date": string | null,"licensing_due_date": string | null,"manufacture_year": number,"model": string,"model_year": number,"notes": string | null,"odometer_km": number,"plate": string,"renavam": string | null,"search_text": string | null,"status": Database["public"]['Enums']["vehicle_status"],"tenant_id": string,"updated_at": string,"updated_by": string | null,"vehicle_type_id": string,"version": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "acquisition_date"?: string | null,"acquisition_notes"?: string | null,"acquisition_type"?: Database["public"]['Enums']["acquisition_type"] | null,"acquisition_value"?: number | null,"brand": string,"chassis"?: string | null,"color": string,"created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"deleted_by"?: string | null,"engine"?: string | null,"fuel"?: Database["public"]['Enums']["fuel_type"],"has_insurance"?: boolean,"id"?: string,"insurance_due_date"?: string | null,"insurance_policy_number"?: string | null,"insurer"?: string | null,"ipva_due_date"?: string | null,"licensing_due_date"?: string | null,"manufacture_year": number,"model": string,"model_year": number,"notes"?: string | null,"odometer_km"?: number,"plate": string,"renavam"?: string | null,"search_text"?: never,"status"?: Database["public"]['Enums']["vehicle_status"],"tenant_id"?: string,"updated_at"?: string,"updated_by"?: string | null,"vehicle_type_id"?: string,"version"?: string | null
                  }
                  Update: {
                    "acquisition_date"?: string | null,"acquisition_notes"?: string | null,"acquisition_type"?: Database["public"]['Enums']["acquisition_type"] | null,"acquisition_value"?: number | null,"brand"?: string,"chassis"?: string | null,"color"?: string,"created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"deleted_by"?: string | null,"engine"?: string | null,"fuel"?: Database["public"]['Enums']["fuel_type"],"has_insurance"?: boolean,"id"?: string,"insurance_due_date"?: string | null,"insurance_policy_number"?: string | null,"insurer"?: string | null,"ipva_due_date"?: string | null,"licensing_due_date"?: string | null,"manufacture_year"?: number,"model"?: string,"model_year"?: number,"notes"?: string | null,"odometer_km"?: number,"plate"?: string,"renavam"?: string | null,"search_text"?: never,"status"?: Database["public"]['Enums']["vehicle_status"],"tenant_id"?: string,"updated_at"?: string,"updated_by"?: string | null,"vehicle_type_id"?: string,"version"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "vehicles_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "vehicles_deleted_by_fkey"
      columns: ["deleted_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "vehicles_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "vehicles_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "vehicles_vehicle_type_id_fkey"
      columns: ["vehicle_type_id"]
isOneToOne: false
      referencedRelation: "rental_simulation_type_summary"
      referencedColumns: ["vehicle_type_id"]
    },{
      foreignKeyName: "vehicles_vehicle_type_id_fkey"
      columns: ["vehicle_type_id"]
isOneToOne: false
      referencedRelation: "vehicle_types"
      referencedColumns: ["id"]
    }
                  ]
                },"whatsapp_messages": {
                  Row: {
                    "contract_version_id": string | null,"created_at": string,"created_by": string | null,"error": string | null,"id": string,"provider": string,"provider_message_id": string | null,"status": string,"tenant_id": string,"to_phone": string
                  }
                  ComputedFields: never
                  Insert: {
                    "contract_version_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"error"?: string | null,"id"?: string,"provider": string,"provider_message_id"?: string | null,"status": string,"tenant_id"?: string,"to_phone": string
                  }
                  Update: {
                    "contract_version_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"error"?: string | null,"id"?: string,"provider"?: string,"provider_message_id"?: string | null,"status"?: string,"tenant_id"?: string,"to_phone"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "whatsapp_messages_contract_version_id_fkey"
      columns: ["contract_version_id"]
isOneToOne: false
      referencedRelation: "contract_versions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "whatsapp_messages_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "whatsapp_messages_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            "rental_deposits": {
                  Row: {
                    "balance": number | null,"contracted": number,"discounted": number,"driver_id": string,"last_received_on": string | null,"number": number,"received": number,"refunded": number,"rental_id": string,"start_date": string,"status": Database["public"]['Enums']["rental_status"],"to_receive": number | null,"vehicle_id": string
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "rentals_driver_id_fkey"
      columns: ["driver_id"]
isOneToOne: false
      referencedRelation: "drivers"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "rentals_vehicle_id_fkey"
      columns: ["vehicle_id"]
isOneToOne: false
      referencedRelation: "vehicles"
      referencedColumns: ["id"]
    }
                  ]
                },"rental_simulation_results": {
                  Row: {
                    "benchmark_diff_month": number | null,"benchmark_diff_year": number | null,"benchmark_month": number | null,"benchmark_rate": number | null,"benchmark_weekly_rent": number | null,"benchmark_year": number | null,"benchmark_year_pct": number | null,"costs": Json | null,"costs_month": number | null,"costs_year": number | null,"days_month": number | null,"depreciation_annual_pct": number | null,"fipe_diff_pct": number | null,"id": string,"margin_pct": number | null,"min_weekly_rent": number | null,"occupancy_pct": number | null,"payback_benchmark_wealth": number | null,"payback_months": number | null,"payback_rental_wealth": number | null,"payback_vehicle_value": number | null,"payback_wealth_diff": number | null,"profit_month": number | null,"profit_year": number | null,"rented_days_month": number | null,"revenue_month": number | null,"revenue_year": number | null,"roi_month_pct": number | null,"roi_year_pct": number | null,"wealth_lead_month": number | null,"wealth_overtake_month": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"rental_simulation_type_summary": {
                  Row: {
                    "avg_benchmark_diff_month": number | null,"avg_profit_month": number | null,"avg_purchase_price": number | null,"avg_roi_month_pct": number | null,"avg_weekly_rent": number | null,"base_kind": Database["public"]['Enums']["vehicle_base_kind"],"best_payback_months": number | null,"best_roi_month_pct": number | null,"simulations": number,"vehicle_type_id": string,"vehicle_type_name": string
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                }
          }
          Functions: {
            "adjustment_reverse":
{ Args: { "p_adjustment": string,"p_reason": string }; Returns: undefined
                           },
"am_platform_admin":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"asaas_account_connect":
{ Args: { "p_account_document": string,"p_account_name": string,"p_api_key": string,"p_environment": string,"p_pix_key_ok": boolean,"p_wallet_id": string,"p_webhook_id": string,"p_webhook_token_hash": string }; Returns: undefined
                           },
"asaas_account_disconnect":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"asaas_account_status":
{ Args: Record<PropertyKey, never>; Returns: {
              "account_document": string,"account_name": string,"connected": boolean,"connected_at": string,"environment": string,"key_hint": string,"last_event_at": string,"pix_key_ok": boolean,"wallet_id": string
            }[]
                           },
"asaas_charge_webhook":
{ Args: { "p_event": string,"p_event_id": string,"p_payment": Json,"p_tenant": string }; Returns: string
                           },
"asaas_tenant_credentials":
{ Args: { "p_tenant": string }; Returns: {
              "active": boolean,"api_key": string,"environment": string,"webhook_token_hash": string
            }[]
                           },
"brand_logo_path":
{ Args: { "p_tenant"?: string }; Returns: string
                           },
"contract_cancel":
{ Args: { "p_reason": string,"p_version": string }; Returns: undefined
                           },
"contract_log_whatsapp_failure":
{ Args: { "p_error": string,"p_provider": string,"p_to": string,"p_version": string }; Returns: undefined
                           },
"contract_register_delivery":
{ Args: { "p_channel": Database["public"]['Enums']["contract_delivery_channel"],"p_message_id"?: string,"p_provider"?: string,"p_to": string,"p_version": string }; Returns: undefined
                           },
"contract_register_generated":
{ Args: { "p_data": Json,"p_path": string,"p_rental": string,"p_sha256": string,"p_size": number,"p_template": string,"p_version": number,"p_version_id": string }; Returns: string
                           },
"contract_register_signed":
{ Args: { "p_confirmed": boolean,"p_file_name": string,"p_path": string,"p_sha256": string,"p_signature_detected": boolean,"p_signed_on": string,"p_size": number,"p_version": string }; Returns: undefined
                           },
"contract_template_new_draft":
{ Args: { "p_from": string }; Returns: string
                           },
"contract_template_publish":
{ Args: { "p_id": string,"p_legal_reviewed"?: boolean }; Returns: undefined
                           },
"deposit_register":
{ Args: { "p_amount": number,"p_date": string,"p_kind": Database["public"]['Enums']["deposit_movement_kind"],"p_method"?: Database["public"]['Enums']["payment_method"],"p_reason"?: string,"p_rental": string }; Returns: string
                           },
"deposit_reverse":
{ Args: { "p_movement": string,"p_reason": string }; Returns: undefined
                           },
"driver_lead_create":
{ Args: { "p_code": string,"p_data": Json,"p_ip_hash": string,"p_token_hash": string }; Returns: string
                           },
"driver_lead_decide":
{ Args: { "p_approve": boolean,"p_lead": string,"p_note"?: string }; Returns: Json
                           },
"driver_lead_email_sent":
{ Args: { "p_kind": string,"p_lead": string }; Returns: undefined
                           },
"driver_lead_link_driver":
{ Args: { "p_driver": string,"p_lead": string }; Returns: undefined
                           },
"driver_lead_submit":
{ Args: { "p_files": Json,"p_lead": string,"p_token_hash": string }; Returns: Json
                           },
"driver_set_whatsapp_opt_out":
{ Args: { "p_driver": string,"p_opt_out": boolean }; Returns: undefined
                           },
"driver_signup_info":
{ Args: { "p_code": string }; Returns: Json
                           },
"expense_distribution":
{ Args: { "p_driver"?: string,"p_from": string,"p_to": string,"p_vehicle"?: string }; Returns: {
              "category": string,"records": number,"source": string,"total": number
            }[]
                           },
"expense_recurrence_end":
{ Args: { "p_end": string,"p_id": string }; Returns: number
                           },
"expense_recurrence_save":
{ Args: { "p_amount": number,"p_category": Database["public"]['Enums']["expense_category"],"p_description": string,"p_end": string,"p_frequency": Database["public"]['Enums']["expense_frequency"],"p_id": string,"p_method": Database["public"]['Enums']["payment_method"],"p_notes": string,"p_start": string,"p_supplier": string,"p_vehicle": string }; Returns: string
                           },
"finance_by_vehicle":
{ Args: { "p_driver"?: string,"p_from": string,"p_to": string,"p_vehicle"?: string }; Returns: {
              "brand": string,"expenses": number,"expenses_paid": number,"maintenance": number,"maintenance_paid": number,"margin": number,"model": string,"plate": string,"received": number,"result_cash": number,"result_competence": number,"revenue": number,"vehicle_id": string,"vehicle_status": Database["public"]['Enums']["vehicle_status"]
            }[]
                           },
"finance_forecast":
{ Args: { "p_from": string,"p_to": string,"p_vehicle"?: string }; Returns: {
              "expenses": number,"maintenance": number,"maintenance_planned": number,"month": string,"receivable_open": number,"received": number,"result": number,"result_projected": number,"revenue": number
            }[]
                           },
"finance_monthly":
{ Args: { "p_driver"?: string,"p_from": string,"p_to": string,"p_vehicle"?: string }; Returns: {
              "default_rate": number,"due_to_date": number,"expenses": number,"expenses_paid": number,"maintenance": number,"maintenance_paid": number,"month": string,"overdue": number,"received": number,"rent": number,"result_cash": number,"result_competence": number,"revenue": number
            }[]
                           },
"finance_periods":
{ Args: { "p_from": string,"p_grain"?: string,"p_to": string,"p_vehicle"?: string }; Returns: {
              "expense_expected": number,"expense_paid": number,"period_end": string,"period_start": string,"received": number,"result_expected": number,"result_realized": number,"revenue_expected": number
            }[]
                           },
"finance_summary":
{ Args: { "p_driver"?: string,"p_from": string,"p_rental"?: string,"p_to": string,"p_vehicle"?: string }; Returns: Json
                           },
"inspection_cancel":
{ Args: { "p_id": string,"p_reason": string }; Returns: undefined
                           },
"inspection_create":
{ Args: { "p_kind": Database["public"]['Enums']["inspection_kind"],"p_rental": string }; Returns: string
                           },
"inspection_finish":
{ Args: { "p_id": string }; Returns: undefined
                           },
"inspection_save":
{ Args: { "p_accessories": (string)[],"p_checklist": Json,"p_condition": Database["public"]['Enums']["inspection_condition"],"p_fuel": number,"p_id": string,"p_notes": string,"p_odometer": number,"p_performed_at": string }; Returns: undefined
                           },
"listing_post_cancel":
{ Args: { "p_post": string }; Returns: undefined
                           },
"listing_post_request":
{ Args: { "p_caption": string,"p_image_path": string,"p_listing": string }; Returns: string
                           },
"log_event":
{ Args: { "p_action": string,"p_context"?: Json,"p_record_id"?: string,"p_table_name"?: string }; Returns: string
                           },
"maintenance_alerts":
{ Args: { "p_vehicle"?: string }; Returns: {
              "category_id": string,"category_name": string,"interval_km": number,"interval_months": number,"last_date": string,"last_km": number,"next_date": string,"next_km": number,"odometer_km": number,"planned_date": string,"planned_id": string,"state": string,"vehicle_id": string
            }[]
                           },
"maintenance_by_category":
{ Args: { "p_from": string,"p_to": string,"p_vehicle"?: string }; Returns: {
              "category_id": string,"category_name": string,"kind": Database["public"]['Enums']["maintenance_kind"],"records": number,"total": number
            }[]
                           },
"message_automation_save":
{ Args: { "p_active": boolean,"p_hours": number,"p_kind": string,"p_template": string }; Returns: string
                           },
"message_dispatch_create":
{ Args: { "p_audience": Database["public"]['Enums']["message_audience"],"p_drivers": (string)[],"p_recurrence": Database["public"]['Enums']["message_recurrence"],"p_starts_at": string,"p_template": string,"p_title": string,"p_until"?: string,"p_values": Json }; Returns: string
                           },
"message_dispatch_set_status":
{ Args: { "p_id": string,"p_status": Database["public"]['Enums']["message_dispatch_status"] }; Returns: undefined
                           },
"message_retry":
{ Args: { "p_id": string }; Returns: string
                           },
"message_send_text":
{ Args: { "p_body": string,"p_driver": string }; Returns: string
                           },
"message_window_open":
{ Args: { "p_driver": string }; Returns: boolean
                           },
"messaging_claim":
{ Args: { "p_dispatch"?: string,"p_limit"?: number }; Returns: {
              "body": string,"id": string,"kind": string,"language": string,"params": Json,"phone": string,"template_name": string,"url_param": string
            }[]
                           },
"messaging_pix_fallback":
{ Args: { "p_message": string,"p_note": string }; Returns: boolean
                           },
"messaging_pix_resolve":
{ Args: { "p_charge": string,"p_message": string }; Returns: Json
                           },
"messaging_result":
{ Args: { "p_error"?: string,"p_id": string,"p_provider_id": string }; Returns: undefined
                           },
"messaging_set_dispatcher":
{ Args: { "p_secret": string,"p_url": string }; Returns: undefined
                           },
"messaging_webhook_inbound":
{ Args: { "p_at": string,"p_body": string,"p_from": string,"p_provider_id": string }; Returns: string
                           },
"messaging_webhook_status":
{ Args: { "p_at": string,"p_error"?: string,"p_provider_id": string,"p_status": string }; Returns: undefined
                           },
"my_subscription":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"payment_reverse":
{ Args: { "p_payment": string,"p_reason": string }; Returns: undefined
                           },
"pix_link":
{ Args: { "p_id": string }; Returns: {
              "amount": number,"code": string,"company": string,"due_date": string,"invoice_url": string,"label": string
            }[]
                           },
"platform_billing_charge_cancelled":
{ Args: { "p_charge": string }; Returns: undefined
                           },
"platform_billing_charge_created":
{ Args: { "p_bank_slip_url": string,"p_billing_type": string,"p_charge": string,"p_external_id": string,"p_invoice_url": string }; Returns: undefined
                           },
"platform_billing_charge_failed":
{ Args: { "p_charge": string,"p_error": string }; Returns: undefined
                           },
"platform_billing_charge_prepare":
{ Args: { "p_force"?: boolean,"p_tenant": string }; Returns: Json
                           },
"platform_billing_due_tenants":
{ Args: { "p_limit"?: number }; Returns: string[]
                           },
"platform_billing_set_customer":
{ Args: { "p_customer": string,"p_tenant": string }; Returns: undefined
                           },
"platform_billing_set_dispatcher":
{ Args: { "p_secret": string,"p_url": string }; Returns: undefined
                           },
"platform_billing_webhook":
{ Args: { "p_event": string,"p_event_id": string,"p_payment": Json }; Returns: string
                           },
"platform_email_claim":
{ Args: { "p_kind": string,"p_recipients": (string)[],"p_ref": string,"p_tenant": string }; Returns: string
                           },
"platform_email_pending":
{ Args: { "p_limit"?: number }; Returns: {
              "data": Json,"kind": string,"recipients": (string)[],"ref": string,"tenant_id": string
            }[]
                           },
"platform_email_result":
{ Args: { "p_error": string,"p_id": string,"p_ok": boolean,"p_provider_id": string }; Returns: undefined
                           },
"platform_email_set_dispatcher":
{ Args: { "p_secret": string,"p_url": string }; Returns: undefined
                           },
"platform_listing_pending_count":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"platform_listing_post_claim":
{ Args: { "p_caption"?: string,"p_post": string }; Returns: {
              "caption": string,"id": string,"image_path": string,"tenant_id": string
            }[]
                           },
"platform_listing_post_reject":
{ Args: { "p_note": string,"p_post": string }; Returns: undefined
                           },
"platform_listing_post_result":
{ Args: { "p_error"?: string,"p_media_id"?: string,"p_permalink"?: string,"p_post": string }; Returns: undefined
                           },
"platform_listing_posts":
{ Args: { "p_limit"?: number,"p_status"?: string }; Returns: {
              "attempts": number,"caption": string,"error": string,"id": string,"image_path": string,"permalink": string,"published_at": string,"requested_at": string,"requested_by_name": string,"review_note": string,"reviewed_at": string,"snapshot": Json,"status": Database["public"]['Enums']["listing_post_status"],"tenant_id": string,"tenant_name": string,"vehicle_id": string,"vehicle_status": Database["public"]['Enums']["vehicle_status"]
            }[]
                           },
"platform_manual_claim":
{ Args: { "p_limit"?: number,"p_tenant"?: string }; Returns: Json[]
                           },
"platform_manual_enqueue":
{ Args: { "p_tenant": string }; Returns: undefined
                           },
"platform_manual_finish":
{ Args: { "p_claim": string,"p_error": string,"p_provider_id": string,"p_retry": boolean,"p_tenant": string }; Returns: boolean
                           },
"platform_open_charges":
{ Args: { "p_tenant": string }; Returns: Json[]
                           },
"platform_overview":
{ Args: { "p_months"?: number }; Returns: Json
                           },
"platform_payment_reverse":
{ Args: { "p_payment": string,"p_reason": string }; Returns: undefined
                           },
"platform_public_info":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"platform_record_payment":
{ Args: { "p_amount": number,"p_method"?: string,"p_months": number,"p_notes"?: string,"p_paid_on": string,"p_period_start"?: string,"p_tenant": string }; Returns: string
                           },
"platform_settings_get":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"platform_settings_update":
{ Args: { "p_charge_days_before"?: number,"p_contact_email": string,"p_contact_whatsapp": string,"p_grace_days": number,"p_payment_instructions": string,"p_price_per_vehicle": number,"p_trial_days": number }; Returns: undefined
                           },
"platform_tenant":
{ Args: { "p_tenant": string }; Returns: Json
                           },
"platform_tenant_suspend":
{ Args: { "p_reason"?: string,"p_suspend": boolean,"p_tenant": string }; Returns: undefined
                           },
"platform_tenant_update":
{ Args: { "p_billing_exempt": boolean,"p_name": string,"p_notes": string,"p_price_per_vehicle": number,"p_tenant": string,"p_trial_ends_at": string }; Returns: undefined
                           },
"platform_tenants":
{ Args: Record<PropertyKey, never>; Returns: {
              "active_rentals": number,"billing_exempt": boolean,"created_at": string,"custom_price": boolean,"drivers": number,"id": string,"last_payment_on": string,"last_sign_in_at": string,"monthly_price": number,"name": string,"overdue_amount": number,"owner_email": string,"paid_until": string,"price_per_vehicle": number,"rentals": number,"state": string,"trial_ends_at": string,"users": number,"vehicles": number
            }[]
                           },
"receivable_adjust":
{ Args: { "p_amount": number,"p_date"?: string,"p_kind": Database["public"]['Enums']["adjustment_kind"],"p_reason": string,"p_receivable": string }; Returns: string
                           },
"receivable_asaas_quote":
{ Args: { "p_receivable": string }; Returns: {
              "amount": number,"charge_due": string,"tenant_id": string
            }[]
                           },
"receivable_delete":
{ Args: { "p_id": string,"p_reason": string }; Returns: string
                           },
"receivable_late_charges":
{ Args: { "p_paid_on": string,"p_receivable": string }; Returns: Json
                           },
"receivable_pay":
{ Args: { "p_amount": number,"p_discount"?: number,"p_discount_reason"?: string,"p_fine"?: number,"p_interest"?: number,"p_method": Database["public"]['Enums']["payment_method"],"p_notes"?: string,"p_paid_on": string,"p_receivable": string,"p_reference"?: string }; Returns: string
                           },
"receivable_update":
{ Args: { "p_description": string,"p_discount": number,"p_due_date": string,"p_fee": number,"p_id": string,"p_reason": string,"p_rent": number }; Returns: {
              "amount_paid": number,
"balance_amount": number | null,
"base_amount": number,
"base_discount": number,
"base_fee": number,
"canceled_at": string | null,
"canceled_reason": string | null,
"created_at": string,
"days": number,
"description": string | null,
"discount_amount": number | null,
"driver_id": string,
"due_date": string,
"extra_discount": number,
"fee_amount": number | null,
"id": string,
"installment_number": number,
"kind": Database["public"]['Enums']["receivable_kind"],
"original_amount": number | null,
"paid_at": string | null,
"period_days": number,
"period_end": string | null,
"period_start": string | null,
"principal_amount": number | null,
"rental_id": string,
"status": Database["public"]['Enums']["receivable_status"],
"surcharge_amount": number,
"tenant_id": string,
"updated_amount": number | null,
"updated_at": string,
"vehicle_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "receivables"
        isOneToOne: true
        isSetofReturn: false
      } },
"record_history":
{ Args: { "p_entity": string,"p_id": string }; Returns: {
              "action": string,"actor_name": string,"changed_fields": (string)[],"details": Json,"occurred_at": string,"table_name": string
            }[]
                           },
"rental_activate":
{ Args: { "p_id": string,"p_odometer_start": number }; Returns: number
                           },
"rental_amend":
{ Args: { "p_discount": number,"p_effective": string,"p_fee": number,"p_id": string,"p_notes": string,"p_period": Database["public"]['Enums']["billing_period"],"p_rent": number }; Returns: number
                           },
"rental_cancel":
{ Args: { "p_id": string,"p_reason": string,"p_vehicle_status"?: Database["public"]['Enums']["vehicle_status"] }; Returns: undefined
                           },
"rental_change_vehicle":
{ Args: { "p_date": string,"p_id": string,"p_new_vehicle": string,"p_notes"?: string,"p_odometer_new_start": number,"p_odometer_old_end": number,"p_old_vehicle_status": Database["public"]['Enums']["vehicle_status"] }; Returns: undefined
                           },
"rental_close":
{ Args: { "p_end": string,"p_id": string,"p_notes"?: string,"p_odometer_end": number,"p_vehicle_status": Database["public"]['Enums']["vehicle_status"] }; Returns: Json
                           },
"rental_close_preview":
{ Args: { "p_end": string,"p_id": string,"p_odometer_end"?: number }; Returns: Json
                           },
"rental_edit":
{ Args: { "p_data": Json,"p_id": string,"p_reason": string }; Returns: Json
                           },
"rental_edit_preview":
{ Args: { "p_data": Json,"p_id": string }; Returns: Json
                           },
"rental_renew":
{ Args: { "p_id": string,"p_new_end": string,"p_notes"?: string }; Returns: number
                           },
"rental_resume":
{ Args: { "p_id": string }; Returns: undefined
                           },
"rental_schedule_preview":
{ Args: { "p_discount"?: number,"p_end": string,"p_fee"?: number,"p_first_due": string,"p_period": Database["public"]['Enums']["billing_period"],"p_rent": number,"p_start": string }; Returns: {
              "days": number,"discount_amount": number,"due_date": string,"fee_amount": number,"period_days": number,"period_end": string,"period_start": string,"principal_amount": number,"seq": number,"total_amount": number
            }[]
                           },
"rental_simulation_preview":
{ Args: { "p_data": Json }; Returns: Json
                           },
"rental_simulation_projection":
{ Args: { "p_id": string,"p_months"?: number }; Returns: {
              "benchmark": number,"benchmark_wealth": number,"investment": number,"month": number,"rental_wealth": number,"vehicle": number,"vehicle_value": number
            }[]
                           },
"rental_suspend":
{ Args: { "p_id": string,"p_reason": string }; Returns: undefined
                           },
"tenant_signup":
{ Args: { "p_email": string,"p_ip_hash": string,"p_name": string }; Returns: string
                           },
"tenant_signup_abort":
{ Args: { "p_tenant": string }; Returns: undefined
                           },
"vehicle_listing_ad":
{ Args: { "p_vehicle": string }; Returns: Json
                           },
"vehicle_payback":
{ Args: { "p_vehicle": string }; Returns: Json
                           }
          }
          Enums: {
            "acquisition_type": "a_vista"|"financiado"|"consorcio"|"leasing"|"outro","adjustment_kind": "desconto"|"juros"|"multa","app_role": "admin"|"gerente"|"operador","billing_period": "semanal"|"mensal","contract_delivery_channel": "whatsapp"|"manual","contract_document_kind": "original"|"assinado","contract_kind": "locacao"|"locacao_compra","contract_status": "gerado"|"enviado_whatsapp"|"aguardando_assinatura"|"assinado"|"cancelado"|"substituido","cost_responsibility": "locador"|"motorista"|"dividido","deposit_movement_kind": "recebimento"|"desconto"|"devolucao","driver_document_kind": "foto_perfil"|"cnh_frente"|"cnh_verso"|"identidade"|"comprovante_residencia"|"outro","driver_lead_status": "enviando"|"em_analise"|"aprovado"|"reprovado","driver_status": "em_analise"|"ativo"|"inativo"|"bloqueado","expense_category": "seguro"|"ipva"|"licenciamento"|"rastreador"|"administracao"|"despesas_administrativas"|"outras","expense_frequency": "semanal"|"mensal","finance_file_kind": "comprovante"|"nota_fiscal"|"boleto"|"outro","fuel_type": "flex"|"gasolina"|"etanol"|"diesel"|"gnv"|"eletrico"|"hibrido","inspection_condition": "otimo"|"bom"|"regular"|"ruim","inspection_kind": "entrega"|"devolucao","inspection_photo_kind": "frente"|"traseira"|"lateral_esquerda"|"lateral_direita"|"interior"|"painel"|"pneus"|"para_brisa"|"avaria","inspection_status": "rascunho"|"concluida"|"cancelada","listing_post_status": "pendente"|"publicando"|"publicada"|"recusada"|"falhou"|"cancelada","maintenance_file_kind": "foto"|"nota_fiscal"|"comprovante","maintenance_kind": "preventiva"|"corretiva","marital_status": "solteiro"|"casado"|"uniao_estavel"|"divorciado"|"separado"|"viuvo","message_audience": "motoristas"|"ativos"|"locacao_ativa"|"parcela_vencida","message_direction": "saida"|"entrada","message_dispatch_status": "ativa"|"pausada"|"concluida"|"cancelada","message_recurrence": "unica"|"diaria"|"semanal"|"mensal","message_status": "pendente"|"enviando"|"enviada"|"entregue"|"lida"|"falhou"|"cancelada"|"recebida","payable_status": "pendente"|"pago"|"cancelado","payment_method": "pix"|"boleto"|"transferencia"|"dinheiro"|"cartao"|"outro","planned_maintenance_status": "prevista"|"realizada"|"cancelada","receivable_kind": "aluguel"|"km_excedente","receivable_status": "em_aberto"|"parcialmente_pago"|"pago"|"cancelado","rental_event_kind": "criada"|"ativada"|"suspensa"|"retomada"|"encerrada"|"cancelada"|"renovada"|"aditada"|"troca_veiculo"|"pagamento"|"estorno"|"ajuste"|"caucao"|"contrato"|"vistoria"|"parcela_editada"|"parcela_excluida"|"editada","rental_status": "pre_cadastro"|"aguardando_contrato"|"aguardando_assinatura"|"contrato_assinado"|"ativa"|"suspensa"|"encerrada"|"cancelada","vehicle_base_kind": "carro"|"moto"|"utilitario"|"caminhao","vehicle_document_kind": "crlv"|"apolice_seguro"|"ipva"|"nota_fiscal"|"outro","vehicle_photo_kind": "frontal"|"traseira"|"lateral_esquerda"|"lateral_direita"|"interna"|"painel"|"adicional","vehicle_status": "disponivel"|"locado"|"em_manutencao"|"indisponivel"|"vendido"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            "acquisition_type": ["a_vista", "financiado", "consorcio", "leasing", "outro"],"adjustment_kind": ["desconto", "juros", "multa"],"app_role": ["admin", "gerente", "operador"],"billing_period": ["semanal", "mensal"],"contract_delivery_channel": ["whatsapp", "manual"],"contract_document_kind": ["original", "assinado"],"contract_kind": ["locacao", "locacao_compra"],"contract_status": ["gerado", "enviado_whatsapp", "aguardando_assinatura", "assinado", "cancelado", "substituido"],"cost_responsibility": ["locador", "motorista", "dividido"],"deposit_movement_kind": ["recebimento", "desconto", "devolucao"],"driver_document_kind": ["foto_perfil", "cnh_frente", "cnh_verso", "identidade", "comprovante_residencia", "outro"],"driver_lead_status": ["enviando", "em_analise", "aprovado", "reprovado"],"driver_status": ["em_analise", "ativo", "inativo", "bloqueado"],"expense_category": ["seguro", "ipva", "licenciamento", "rastreador", "administracao", "despesas_administrativas", "outras"],"expense_frequency": ["semanal", "mensal"],"finance_file_kind": ["comprovante", "nota_fiscal", "boleto", "outro"],"fuel_type": ["flex", "gasolina", "etanol", "diesel", "gnv", "eletrico", "hibrido"],"inspection_condition": ["otimo", "bom", "regular", "ruim"],"inspection_kind": ["entrega", "devolucao"],"inspection_photo_kind": ["frente", "traseira", "lateral_esquerda", "lateral_direita", "interior", "painel", "pneus", "para_brisa", "avaria"],"inspection_status": ["rascunho", "concluida", "cancelada"],"listing_post_status": ["pendente", "publicando", "publicada", "recusada", "falhou", "cancelada"],"maintenance_file_kind": ["foto", "nota_fiscal", "comprovante"],"maintenance_kind": ["preventiva", "corretiva"],"marital_status": ["solteiro", "casado", "uniao_estavel", "divorciado", "separado", "viuvo"],"message_audience": ["motoristas", "ativos", "locacao_ativa", "parcela_vencida"],"message_direction": ["saida", "entrada"],"message_dispatch_status": ["ativa", "pausada", "concluida", "cancelada"],"message_recurrence": ["unica", "diaria", "semanal", "mensal"],"message_status": ["pendente", "enviando", "enviada", "entregue", "lida", "falhou", "cancelada", "recebida"],"payable_status": ["pendente", "pago", "cancelado"],"payment_method": ["pix", "boleto", "transferencia", "dinheiro", "cartao", "outro"],"planned_maintenance_status": ["prevista", "realizada", "cancelada"],"receivable_kind": ["aluguel", "km_excedente"],"receivable_status": ["em_aberto", "parcialmente_pago", "pago", "cancelado"],"rental_event_kind": ["criada", "ativada", "suspensa", "retomada", "encerrada", "cancelada", "renovada", "aditada", "troca_veiculo", "pagamento", "estorno", "ajuste", "caucao", "contrato", "vistoria", "parcela_editada", "parcela_excluida", "editada"],"rental_status": ["pre_cadastro", "aguardando_contrato", "aguardando_assinatura", "contrato_assinado", "ativa", "suspensa", "encerrada", "cancelada"],"vehicle_base_kind": ["carro", "moto", "utilitario", "caminhao"],"vehicle_document_kind": ["crlv", "apolice_seguro", "ipva", "nota_fiscal", "outro"],"vehicle_photo_kind": ["frontal", "traseira", "lateral_esquerda", "lateral_direita", "interna", "painel", "adicional"],"vehicle_status": ["disponivel", "locado", "em_manutencao", "indisponivel", "vendido"]
          }
        }
} as const
