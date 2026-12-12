-- ============================================================================
-- Migration: 20261212041524_grant_service_role_table_privileges.sql
-- Project:   COM-PAR-TIR
-- Purpose:   Grant explicit table privileges to service_role (required for
--            scheduled expired-room cleanup and admin maintenance after
--            revoking PUBLIC/anon/authenticated write privileges).
-- ============================================================================

GRANT ALL ON TABLE public.rooms, public.players, public.notebooks, public.notebook_pages TO service_role;

