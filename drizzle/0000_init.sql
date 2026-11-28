CREATE TYPE "public"."data_source" AS ENUM('DEMO', 'MANUAL', 'YOUTUBE', 'YOUTUBE_RSS', 'TMDB', 'JUSTWATCH', 'THESPORTSDB');--> statement-breakpoint
CREATE TYPE "public"."follow_type" AS ENUM('COMPETITION', 'TEAM', 'PLAYER');--> statement-breakpoint
CREATE TYPE "public"."integration_health" AS ENUM('OK', 'ERROR', 'DEMO', 'DISABLED', 'NEVER_RUN');--> statement-breakpoint
CREATE TYPE "public"."interest_type" AS ENUM('ACTOR', 'DIRECTOR', 'FRANCHISE', 'TOPIC');--> statement-breakpoint
CREATE TYPE "public"."list_kind" AS ENUM('WATCHLIST', 'FOLLOWING', 'FAVORITE');--> statement-breakpoint
CREATE TYPE "public"."live_status" AS ENUM('NONE', 'LIVE', 'UPCOMING', 'COMPLETED');--> statement-breakpoint
CREATE TYPE "public"."offer_type" AS ENUM('FLATRATE', 'FREE', 'ADS', 'RENT', 'BUY');--> statement-breakpoint
CREATE TYPE "public"."platform_kind" AS ENUM('SVOD', 'AVOD', 'VIDEO', 'SPORTS', 'TV');--> statement-breakpoint
CREATE TYPE "public"."role" AS ENUM('ADMIN', 'VIEWER');--> statement-breakpoint
CREATE TYPE "public"."sport_event_status" AS ENUM('SCHEDULED', 'LIVE', 'FINISHED', 'POSTPONED', 'CANCELLED');--> statement-breakpoint
CREATE TYPE "public"."title_type" AS ENUM('MOVIE', 'SERIES');--> statement-breakpoint
CREATE TABLE "api_cache" (
	"key" text PRIMARY KEY NOT NULL,
	"value" jsonb NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "availabilities" (
	"id" text PRIMARY KEY NOT NULL,
	"title_id" text NOT NULL,
	"platform_id" text NOT NULL,
	"region" text NOT NULL,
	"offer_type" "offer_type" DEFAULT 'FLATRATE' NOT NULL,
	"url" text,
	"source" "data_source" NOT NULL,
	"available_since" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "followed_sport_entities" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"sport_id" text NOT NULL,
	"type" "follow_type" NOT NULL,
	"name" text NOT NULL,
	"external_provider" "data_source",
	"external_id" text,
	"preferred_platform_id" text,
	"reminder_minutes" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "integration_logs" (
	"id" text PRIMARY KEY NOT NULL,
	"source" text NOT NULL,
	"ok" boolean NOT NULL,
	"message" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "integration_status" (
	"source" text PRIMARY KEY NOT NULL,
	"health" "integration_health" DEFAULT 'NEVER_RUN' NOT NULL,
	"last_run_at" timestamp with time zone,
	"last_success_at" timestamp with time zone,
	"last_error" text,
	"items_updated" integer DEFAULT 0 NOT NULL,
	"duration_ms" integer,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "followed_interests" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"type" "interest_type" NOT NULL,
	"name" text NOT NULL,
	"tmdb_id" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "list_items" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"title_id" text NOT NULL,
	"kind" "list_kind" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "streaming_platforms" (
	"id" text PRIMARY KEY NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"kind" "platform_kind" NOT NULL,
	"home_url" text NOT NULL,
	"search_url_template" text,
	"logo_url" text,
	"color" text DEFAULT '#64748b' NOT NULL,
	"tmdb_provider_id" integer,
	"justwatch_provider_id" integer,
	"enabled" boolean DEFAULT true NOT NULL,
	"sort_order" integer DEFAULT 100 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "streaming_platforms_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "content_preferences" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"favorite_genres" text[] DEFAULT '{}'::text[] NOT NULL,
	"excluded_genres" text[] DEFAULT '{}'::text[] NOT NULL,
	"languages" text[] DEFAULT '{}'::text[] NOT NULL,
	"weight_new_releases" integer DEFAULT 7 NOT NULL,
	"weight_trending" integer DEFAULT 5 NOT NULL,
	"weight_recommendations" integer DEFAULT 6 NOT NULL,
	"weight_already_watched" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "content_preferences_user_id_unique" UNIQUE("user_id")
);
--> statement-breakpoint
CREATE TABLE "sport_events" (
	"id" text PRIMARY KEY NOT NULL,
	"source" "data_source" NOT NULL,
	"external_id" text NOT NULL,
	"sport_id" text NOT NULL,
	"competition" text NOT NULL,
	"competition_external_id" text,
	"title" text NOT NULL,
	"home_name" text,
	"away_name" text,
	"home_external_id" text,
	"away_external_id" text,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone,
	"status" "sport_event_status" DEFAULT 'SCHEDULED' NOT NULL,
	"status_detail" text,
	"score_home" integer,
	"score_away" integer,
	"venue" text,
	"broadcasters" text[] DEFAULT '{}'::text[] NOT NULL,
	"platform_id" text,
	"watch_url" text,
	"image_url" text,
	"description" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sports" (
	"id" text PRIMARY KEY NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"external_name" text,
	"icon" text,
	"sort_order" integer DEFAULT 100 NOT NULL,
	CONSTRAINT "sports_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "user_subscriptions" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"platform_id" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "titles" (
	"id" text PRIMARY KEY NOT NULL,
	"source" "data_source" NOT NULL,
	"tmdb_id" integer,
	"justwatch_id" integer,
	"type" "title_type" NOT NULL,
	"title" text NOT NULL,
	"original_title" text,
	"year" integer,
	"genres" text[] DEFAULT '{}'::text[] NOT NULL,
	"overview" text,
	"poster_url" text,
	"backdrop_url" text,
	"original_language" text,
	"release_date" timestamp with time zone,
	"popularity" double precision,
	"vote_average" double precision,
	"is_trending" boolean DEFAULT false NOT NULL,
	"latest_season" integer,
	"last_episode_air_date" timestamp with time zone,
	"last_episode_label" text,
	"next_episode_air_date" timestamp with time zone,
	"next_episode_label" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tv_channels" (
	"id" text PRIMARY KEY NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"logo_url" text,
	"watch_url" text NOT NULL,
	"color" text DEFAULT '#334155' NOT NULL,
	"category" text,
	"enabled" boolean DEFAULT true NOT NULL,
	"favorite" boolean DEFAULT false NOT NULL,
	"sort_order" integer DEFAULT 100 NOT NULL,
	"schedule_source" "data_source" DEFAULT 'MANUAL' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tv_channels_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "tv_programs" (
	"id" text PRIMARY KEY NOT NULL,
	"channel_id" text NOT NULL,
	"title" text NOT NULL,
	"description" text,
	"category" text,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"source" "data_source" DEFAULT 'MANUAL' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user_sports" (
	"user_id" text NOT NULL,
	"sport_id" text NOT NULL,
	CONSTRAINT "user_sports_user_id_sport_id_pk" PRIMARY KEY("user_id","sport_id")
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" text PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"name" text,
	"password_hash" text NOT NULL,
	"role" "role" DEFAULT 'ADMIN' NOT NULL,
	"timezone" text DEFAULT 'America/Argentina/Buenos_Aires' NOT NULL,
	"region" text DEFAULT 'AR' NOT NULL,
	"language" text DEFAULT 'es-AR' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "watch_history" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"title_id" text,
	"external_ref" text,
	"season" integer,
	"episode" integer,
	"progress" double precision,
	"watched_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "youtube_channels" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"channel_id" text NOT NULL,
	"handle" text,
	"title" text NOT NULL,
	"thumbnail_url" text,
	"uploads_playlist_id" text,
	"category" text,
	"priority" integer DEFAULT 100 NOT NULL,
	"show_videos" boolean DEFAULT true NOT NULL,
	"show_lives" boolean DEFAULT true NOT NULL,
	"show_upcoming" boolean DEFAULT true NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"is_demo" boolean DEFAULT false NOT NULL,
	"last_synced_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "youtube_videos" (
	"id" text PRIMARY KEY NOT NULL,
	"channel_ref_id" text NOT NULL,
	"title" text NOT NULL,
	"description" text,
	"thumbnail_url" text,
	"published_at" timestamp with time zone NOT NULL,
	"duration_sec" integer,
	"live_status" "live_status" DEFAULT 'NONE' NOT NULL,
	"scheduled_start" timestamp with time zone,
	"actual_start" timestamp with time zone,
	"actual_end" timestamp with time zone,
	"concurrent_viewers" integer,
	"source" "data_source" NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "availabilities" ADD CONSTRAINT "availabilities_title_id_titles_id_fk" FOREIGN KEY ("title_id") REFERENCES "public"."titles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "availabilities" ADD CONSTRAINT "availabilities_platform_id_streaming_platforms_id_fk" FOREIGN KEY ("platform_id") REFERENCES "public"."streaming_platforms"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "followed_sport_entities" ADD CONSTRAINT "followed_sport_entities_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "followed_sport_entities" ADD CONSTRAINT "followed_sport_entities_sport_id_sports_id_fk" FOREIGN KEY ("sport_id") REFERENCES "public"."sports"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "followed_sport_entities" ADD CONSTRAINT "followed_sport_entities_preferred_platform_id_streaming_platforms_id_fk" FOREIGN KEY ("preferred_platform_id") REFERENCES "public"."streaming_platforms"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "followed_interests" ADD CONSTRAINT "followed_interests_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "list_items" ADD CONSTRAINT "list_items_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "list_items" ADD CONSTRAINT "list_items_title_id_titles_id_fk" FOREIGN KEY ("title_id") REFERENCES "public"."titles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content_preferences" ADD CONSTRAINT "content_preferences_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sport_events" ADD CONSTRAINT "sport_events_sport_id_sports_id_fk" FOREIGN KEY ("sport_id") REFERENCES "public"."sports"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sport_events" ADD CONSTRAINT "sport_events_platform_id_streaming_platforms_id_fk" FOREIGN KEY ("platform_id") REFERENCES "public"."streaming_platforms"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_subscriptions" ADD CONSTRAINT "user_subscriptions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_subscriptions" ADD CONSTRAINT "user_subscriptions_platform_id_streaming_platforms_id_fk" FOREIGN KEY ("platform_id") REFERENCES "public"."streaming_platforms"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tv_programs" ADD CONSTRAINT "tv_programs_channel_id_tv_channels_id_fk" FOREIGN KEY ("channel_id") REFERENCES "public"."tv_channels"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_sports" ADD CONSTRAINT "user_sports_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_sports" ADD CONSTRAINT "user_sports_sport_id_sports_id_fk" FOREIGN KEY ("sport_id") REFERENCES "public"."sports"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "watch_history" ADD CONSTRAINT "watch_history_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "watch_history" ADD CONSTRAINT "watch_history_title_id_titles_id_fk" FOREIGN KEY ("title_id") REFERENCES "public"."titles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "youtube_channels" ADD CONSTRAINT "youtube_channels_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "youtube_videos" ADD CONSTRAINT "youtube_videos_channel_ref_id_youtube_channels_id_fk" FOREIGN KEY ("channel_ref_id") REFERENCES "public"."youtube_channels"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "availability_uq" ON "availabilities" USING btree ("title_id","platform_id","region","offer_type");--> statement-breakpoint
CREATE INDEX "availability_region_idx" ON "availabilities" USING btree ("region");--> statement-breakpoint
CREATE UNIQUE INDEX "followed_sport_uq" ON "followed_sport_entities" USING btree ("user_id","sport_id","type","name");--> statement-breakpoint
CREATE INDEX "integration_log_idx" ON "integration_logs" USING btree ("source","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "interest_uq" ON "followed_interests" USING btree ("user_id","type","name");--> statement-breakpoint
CREATE UNIQUE INDEX "list_item_uq" ON "list_items" USING btree ("user_id","title_id","kind");--> statement-breakpoint
CREATE UNIQUE INDEX "sport_event_source_uq" ON "sport_events" USING btree ("source","external_id");--> statement-breakpoint
CREATE INDEX "sport_event_starts_idx" ON "sport_events" USING btree ("starts_at");--> statement-breakpoint
CREATE UNIQUE INDEX "user_platform_uq" ON "user_subscriptions" USING btree ("user_id","platform_id");--> statement-breakpoint
CREATE UNIQUE INDEX "title_tmdb_uq" ON "titles" USING btree ("type","tmdb_id");--> statement-breakpoint
CREATE INDEX "title_release_idx" ON "titles" USING btree ("release_date");--> statement-breakpoint
CREATE INDEX "tv_program_channel_idx" ON "tv_programs" USING btree ("channel_id","starts_at");--> statement-breakpoint
CREATE INDEX "watch_history_user_idx" ON "watch_history" USING btree ("user_id","watched_at");--> statement-breakpoint
CREATE UNIQUE INDEX "yt_channel_uq" ON "youtube_channels" USING btree ("user_id","channel_id");--> statement-breakpoint
CREATE INDEX "yt_video_published_idx" ON "youtube_videos" USING btree ("published_at");--> statement-breakpoint
CREATE INDEX "yt_video_live_idx" ON "youtube_videos" USING btree ("live_status");