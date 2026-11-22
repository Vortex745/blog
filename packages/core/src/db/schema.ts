import { sqliteTable, text } from "drizzle-orm/sqlite-core";

// Drizzle definitions of the 5 content tables. Column keys match the database
// column names one-to-one so raw rows stay assignable to the ArticleRow /
// ProjectRow / AboutRow / HomeRow / GalleryRow types used by the row→domain
// mappers in content-store.ts. The DDL produced here must stay identical to
// the bundled statements in db/ensure-schema.ts — same names, same defaults,
// tags/philosophy/skills as JSON text, dates as text.

export const adminArticles = sqliteTable("admin_articles", {
  id: text("id").primaryKey(),
  title: text("title").notNull().default(""),
  content: text("content").notNull().default(""),
  description: text("description").notNull().default(""),
  cover_image: text("cover_image").notNull().default(""),
  tags: text("tags").notNull().default("[]"),
  date: text("date").notNull(),
  updated_at: text("updated_at"),
});

export const adminProjects = sqliteTable("admin_projects", {
  id: text("id").primaryKey(),
  title: text("title").notNull().default(""),
  category: text("category").notNull().default(""),
  tech: text("tech").notNull().default(""),
  url: text("url").notNull().default(""),
  description: text("description").notNull().default(""),
  image_data: text("image_data").notNull().default(""),
  tags: text("tags").notNull().default("[]"),
  date: text("date").notNull(),
  updated_at: text("updated_at"),
});

export const adminAbout = sqliteTable("admin_about", {
  id: text("id").primaryKey(),
  name: text("name").notNull().default(""),
  role: text("role").notNull().default(""),
  avatar: text("avatar").notNull().default(""),
  bio: text("bio").notNull().default(""),
  description: text("description").notNull().default(""),
  philosophy: text("philosophy").notNull().default("[]"),
  skills: text("skills").notNull().default("[]"),
  updated_at: text("updated_at"),
});

export const adminHome = sqliteTable("admin_home", {
  id: text("id").primaryKey(),
  generated_date: text("generated_date").notNull().default(""),
  guidance: text("guidance").notNull().default(""),
  hero_title: text("hero_title").notNull().default(""),
  hero_lead: text("hero_lead").notNull().default(""),
  quote_text: text("quote_text").notNull().default(""),
  quote_author: text("quote_author").notNull().default(""),
  updated_at: text("updated_at"),
});

export const adminGallery = sqliteTable("admin_gallery", {
  id: text("id").primaryKey(),
  title: text("title").notNull().default(""),
  image_data: text("image_data").notNull().default(""),
  description: text("description").notNull().default(""),
  category: text("category").notNull().default(""),
  tags: text("tags").notNull().default("[]"),
  date: text("date").notNull(),
  updated_at: text("updated_at"),
});
