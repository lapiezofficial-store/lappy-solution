-- ============================================================================
-- LAPIEZ OPTIONAL & REVERSIBLE RLS HARDENING SCRIPT (DO NOT RUN BLINDLY)
-- ============================================================================
-- Verified State (2026-12-10):
--   All 34 public-schema tables currently grant ZERO privileges (NONE) to
--   Supabase roles `anon` and `authenticated`. 12 tables already have RLS
--   enabled; 22 operational/relational tables listed below do not.
--
--   Prisma connects via privileged `postgres` / `service_role`, which bypasses
--   RLS. Enabling RLS without permissive `anon`/`authenticated` policies adds
--   defense-in-depth blocking PostgREST Data API reads/writes even if schema
--   privileges were ever accidentally granted in future.
-- ============================================================================

-- [UP] Enable default-deny RLS on the 22 remaining public tables:
ALTER TABLE public."AuditLog" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."CodCollection" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."CodSettlement" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."Coupon" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."DeliveryConfig" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."DeliveryQuote" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."DeliveryVehicle" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."ExpenseRecord" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."LeaveRequest" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."Notification" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."OrderChatMessage" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."PackingRecord" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."ProductVariant" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."ReturnRequest" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."Rider" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."RiderActivity" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."RiderCallLog" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."RiderDocument" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."RiderPayout" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."StaffTask" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."StaffUser" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."WarrantyClaim" ENABLE ROW LEVEL SECURITY;

-- ============================================================================
-- [ROLLBACK / DOWN] Revert to exact Phase 3/4 baseline RLS state if needed:
-- ============================================================================
-- ALTER TABLE public."AuditLog" DISABLE ROW LEVEL SECURITY;
-- ALTER TABLE public."CodCollection" DISABLE ROW LEVEL SECURITY;
-- ALTER TABLE public."CodSettlement" DISABLE ROW LEVEL SECURITY;
-- ALTER TABLE public."Coupon" DISABLE ROW LEVEL SECURITY;
-- ALTER TABLE public."DeliveryConfig" DISABLE ROW LEVEL SECURITY;
-- ALTER TABLE public."DeliveryQuote" DISABLE ROW LEVEL SECURITY;
-- ALTER TABLE public."DeliveryVehicle" DISABLE ROW LEVEL SECURITY;
-- ALTER TABLE public."ExpenseRecord" DISABLE ROW LEVEL SECURITY;
-- ALTER TABLE public."LeaveRequest" DISABLE ROW LEVEL SECURITY;
-- ALTER TABLE public."Notification" DISABLE ROW LEVEL SECURITY;
-- ALTER TABLE public."OrderChatMessage" DISABLE ROW LEVEL SECURITY;
-- ALTER TABLE public."PackingRecord" DISABLE ROW LEVEL SECURITY;
-- ALTER TABLE public."ProductVariant" DISABLE ROW LEVEL SECURITY;
-- ALTER TABLE public."ReturnRequest" DISABLE ROW LEVEL SECURITY;
-- ALTER TABLE public."Rider" DISABLE ROW LEVEL SECURITY;
-- ALTER TABLE public."RiderActivity" DISABLE ROW LEVEL SECURITY;
-- ALTER TABLE public."RiderCallLog" DISABLE ROW LEVEL SECURITY;
-- ALTER TABLE public."RiderDocument" DISABLE ROW LEVEL SECURITY;
-- ALTER TABLE public."RiderPayout" DISABLE ROW LEVEL SECURITY;
-- ALTER TABLE public."StaffTask" DISABLE ROW LEVEL SECURITY;
-- ALTER TABLE public."StaffUser" DISABLE ROW LEVEL SECURITY;
-- ALTER TABLE public."WarrantyClaim" DISABLE ROW LEVEL SECURITY;
