-- Additional profile / booking skill levels.

ALTER TYPE public.skill_level ADD VALUE IF NOT EXISTS 'novice';
ALTER TYPE public.skill_level ADD VALUE IF NOT EXISTS 'low_intermediate';