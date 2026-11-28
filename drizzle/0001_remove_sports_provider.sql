ALTER TABLE "availabilities" ALTER COLUMN "source" SET DATA TYPE text;--> statement-breakpoint
ALTER TABLE "followed_sport_entities" ALTER COLUMN "external_provider" SET DATA TYPE text;--> statement-breakpoint
ALTER TABLE "sport_events" ALTER COLUMN "source" SET DATA TYPE text;--> statement-breakpoint
ALTER TABLE "titles" ALTER COLUMN "source" SET DATA TYPE text;--> statement-breakpoint
ALTER TABLE "tv_channels" ALTER COLUMN "schedule_source" SET DATA TYPE text;--> statement-breakpoint
ALTER TABLE "tv_channels" ALTER COLUMN "schedule_source" SET DEFAULT 'MANUAL'::text;--> statement-breakpoint
ALTER TABLE "tv_programs" ALTER COLUMN "source" SET DATA TYPE text;--> statement-breakpoint
ALTER TABLE "tv_programs" ALTER COLUMN "source" SET DEFAULT 'MANUAL'::text;--> statement-breakpoint
ALTER TABLE "youtube_videos" ALTER COLUMN "source" SET DATA TYPE text;--> statement-breakpoint
-- Limpieza: valores que ya no existen en el enum (proveedor deportivo eliminado).
UPDATE "followed_sport_entities" SET "external_provider" = NULL WHERE "external_provider" NOT IN ('DEMO', 'MANUAL', 'YOUTUBE', 'YOUTUBE_RSS', 'TMDB', 'JUSTWATCH');--> statement-breakpoint
DELETE FROM "sport_events" WHERE "source" NOT IN ('DEMO', 'MANUAL', 'YOUTUBE', 'YOUTUBE_RSS', 'TMDB', 'JUSTWATCH');--> statement-breakpoint
DROP TYPE "public"."data_source";--> statement-breakpoint
CREATE TYPE "public"."data_source" AS ENUM('DEMO', 'MANUAL', 'YOUTUBE', 'YOUTUBE_RSS', 'TMDB', 'JUSTWATCH');--> statement-breakpoint
ALTER TABLE "availabilities" ALTER COLUMN "source" SET DATA TYPE "public"."data_source" USING "source"::"public"."data_source";--> statement-breakpoint
ALTER TABLE "followed_sport_entities" ALTER COLUMN "external_provider" SET DATA TYPE "public"."data_source" USING "external_provider"::"public"."data_source";--> statement-breakpoint
ALTER TABLE "sport_events" ALTER COLUMN "source" SET DATA TYPE "public"."data_source" USING "source"::"public"."data_source";--> statement-breakpoint
ALTER TABLE "titles" ALTER COLUMN "source" SET DATA TYPE "public"."data_source" USING "source"::"public"."data_source";--> statement-breakpoint
ALTER TABLE "tv_channels" ALTER COLUMN "schedule_source" SET DEFAULT 'MANUAL'::"public"."data_source";--> statement-breakpoint
ALTER TABLE "tv_channels" ALTER COLUMN "schedule_source" SET DATA TYPE "public"."data_source" USING "schedule_source"::"public"."data_source";--> statement-breakpoint
ALTER TABLE "tv_programs" ALTER COLUMN "source" SET DEFAULT 'MANUAL'::"public"."data_source";--> statement-breakpoint
ALTER TABLE "tv_programs" ALTER COLUMN "source" SET DATA TYPE "public"."data_source" USING "source"::"public"."data_source";--> statement-breakpoint
ALTER TABLE "youtube_videos" ALTER COLUMN "source" SET DATA TYPE "public"."data_source" USING "source"::"public"."data_source";