ALTER TYPE "public"."data_source" ADD VALUE 'OLE';--> statement-breakpoint
CREATE TABLE "sport_channel_mappings" (
	"id" text PRIMARY KEY NOT NULL,
	"source" "data_source" NOT NULL,
	"channel_slug" text NOT NULL,
	"channel_name" text NOT NULL,
	"platform_id" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "sport_events" ADD COLUMN "channels" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "sport_channel_mappings" ADD CONSTRAINT "sport_channel_mappings_platform_id_streaming_platforms_id_fk" FOREIGN KEY ("platform_id") REFERENCES "public"."streaming_platforms"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "sport_channel_mapping_uq" ON "sport_channel_mappings" USING btree ("source","channel_slug");