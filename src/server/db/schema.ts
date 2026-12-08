import {
  bigint,
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { generateShareCode } from "@/lib/raids/share";

const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
};

/* ------------------------------------------------------------------ */
/* Authentification (format attendu par Better Auth)                    */
/* ------------------------------------------------------------------ */

export const userRole = pgEnum("user_role", ["pending", "member", "officer", "admin"]);
export const userStatus = pgEnum("user_status", ["active", "kicked", "banned"]);

export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  role: userRole("role").notNull().default("pending"),
  status: userStatus("status").notNull().default("active"),
  /** Compte de test créé par un admin : sans connexion possible, pilotable depuis l'aperçu. */
  isTest: boolean("is_test").notNull().default(false),
  ...timestamps,
});

export const session = pgTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    token: text("token").notNull().unique(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    ...timestamps,
  },
  (t) => [index("session_user_idx").on(t.userId)],
);

export const account = pgTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at", { withTimezone: true }),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at", { withTimezone: true }),
    scope: text("scope"),
    password: text("password"),
    ...timestamps,
  },
  (t) => [
    index("account_user_idx").on(t.userId),
    uniqueIndex("account_provider_account_uq").on(t.providerId, t.accountId),
  ],
);

export const verification = pgTable(
  "verification",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    ...timestamps,
  },
  (t) => [index("verification_identifier_idx").on(t.identifier)],
);

export const rateLimit = pgTable("rate_limit", {
  id: text("id").primaryKey(),
  key: text("key").notNull().unique(),
  count: integer("count").notNull(),
  lastRequest: bigint("last_request", { mode: "number" }).notNull(),
});

/* ------------------------------------------------------------------ */
/* Personnages                                                         */
/* ------------------------------------------------------------------ */

export const combatRole = pgEnum("combat_role", ["tank", "heal", "dps"]);

export const character = pgTable(
  "character",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** Identifiant Battle.net du personnage ; null pour une saisie de secours. */
    bnetId: text("bnet_id"),
    name: text("name").notNull(),
    surname: text("surname"),
    classSlug: text("class_slug").notNull(),
    raceName: text("race_name"),
    level: integer("level").notNull(),
    realm: text("realm"),
    role: combatRole("role").notNull(),
    isMain: boolean("is_main").notNull().default(false),
    bnetVerified: boolean("bnet_verified").notNull().default(false),
    ...timestamps,
  },
  (t) => [
    index("character_user_idx").on(t.userId),
    uniqueIndex("character_bnet_uq").on(t.bnetId),
    uniqueIndex("character_one_main_per_user_uq")
      .on(t.userId)
      .where(sql`${t.isMain}`),
    check("character_level_ck", sql`${t.level} between 1 and 60`),
  ],
);

/* ------------------------------------------------------------------ */
/* Rosters et métiers                                                  */
/* ------------------------------------------------------------------ */

/** Affectation manuelle d'un joueur à un roster (10, 20 ou 40), faite par un officier. */
export const rosterMember = pgTable(
  "roster_member",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    size: smallint("size").notNull(),
    assignedBy: text("assigned_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.size] }),
    index("roster_member_size_idx").on(t.size),
    check("roster_member_size_ck", sql`${t.size} in (10, 20, 40)`),
  ],
);

/** Métiers déclarés par le joueur (repli quand Battle.net ne les fournit pas). */
export const profession = pgTable(
  "profession",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    slug: text("slug").notNull(),
    skill: smallint("skill"),
    ...timestamps,
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.slug] }),
    check("profession_skill_ck", sql`${t.skill} is null or ${t.skill} between 1 and 300`),
  ],
);

/* ------------------------------------------------------------------ */
/* Raids et inscriptions                                               */
/* ------------------------------------------------------------------ */

export const raidStatus = pgEnum("raid_status", ["scheduled", "cancelled"]);
export const signupStatus = pgEnum("signup_status", ["present", "bench", "absent"]);

export const raidEvent = pgTable(
  "raid_event",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    instanceSlug: text("instance_slug").notNull(),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    needTank: integer("need_tank").notNull().default(0),
    needHeal: integer("need_heal").notNull().default(0),
    needDps: integer("need_dps").notNull().default(0),
    notes: text("notes"),
    status: raidStatus("status").notNull().default("scheduled"),
    /** Commentaire de bilan laissé par un officier une fois le raid terminé. */
    reviewNote: text("review_note"),
    /** Date d'archivage : un raid archivé n'apparaît plus que dans les archives. */
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
    /** Code du lien court de partage (`/r/<code>`), voir `src/lib/raids/share.ts`. */
    shareCode: text("share_code")
      .notNull()
      .$defaultFn(() => generateShareCode()),
    ...timestamps,
  },
  (t) => [
    index("raid_event_starts_idx").on(t.startsAt),
    uniqueIndex("raid_event_share_code_uq").on(t.shareCode),
    check(
      "raid_event_needs_ck",
      sql`${t.needTank} >= 0 and ${t.needHeal} >= 0 and ${t.needDps} >= 0`,
    ),
  ],
);

export const signup = pgTable(
  "signup",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    eventId: uuid("event_id")
      .notNull()
      .references(() => raidEvent.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    characterId: uuid("character_id")
      .notNull()
      .references(() => character.id, { onDelete: "cascade" }),
    status: signupStatus("status").notNull(),
    comment: text("comment"),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("signup_event_user_uq").on(t.eventId, t.userId),
    index("signup_event_idx").on(t.eventId),
  ],
);

/**
 * Groupes d'un raid (cases de 5) : remplis par l'import de l'addon (norme ELY1,
 * `docs/norme-import-raid.md`), par les inscriptions « présent » du site et par les officiers.
 * Case i = groupe ceil(i / 5). Un joueur sans compte sur le site (« NI ») reste une place
 * nommée (`playerName`) sans personnage relié. Disposition calculée par `src/lib/raids/groups.ts`.
 */
export const raidSlot = pgTable(
  "raid_slot",
  {
    eventId: uuid("event_id")
      .notNull()
      .references(() => raidEvent.id, { onDelete: "cascade" }),
    position: smallint("position").notNull(),
    classSlug: text("class_slug").notNull(),
    role: combatRole("role").notNull(),
    /**
     * Rôle fixé par l'import ou par un officier. Sinon (joueur placé depuis son inscription),
     * la case suit le rôle du personnage choisi par le joueur.
     */
    roleLocked: boolean("role_locked").notNull().default(true),
    /** Nom envoyé par l'addon (`Nom-Surnom`) ; null pour une place à pourvoir. */
    playerName: text("player_name"),
    /** Personnage du site reconnu pour ce nom, s'il existe. */
    characterId: uuid("character_id").references(() => character.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.eventId, t.position] }),
    check("raid_slot_position_ck", sql`${t.position} between 1 and 40`),
    check(
      "raid_slot_player_name_ck",
      sql`${t.playerName} is null or char_length(${t.playerName}) between 1 and 40`,
    ),
  ],
);

/* ------------------------------------------------------------------ */
/* Candidatures                                                        */
/* ------------------------------------------------------------------ */

export const applicationStatus = pgEnum("application_status", ["pending", "accepted", "rejected"]);

export const application = pgTable(
  "application",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    characterName: text("character_name").notNull(),
    battletag: text("battletag").notNull(),
    age: integer("age").notNull(),
    availability: text("availability").notNull(),
    message: text("message").notNull(),
    status: applicationStatus("status").notNull().default("pending"),
    reviewedBy: text("reviewed_by").references(() => user.id, { onDelete: "set null" }),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    index("application_user_idx").on(t.userId),
    index("application_status_idx").on(t.status, t.createdAt),
    uniqueIndex("application_one_pending_per_user_uq")
      .on(t.userId)
      .where(sql`${t.status} = 'pending'`),
    check("application_age_ck", sql`${t.age} between 13 and 99`),
  ],
);

/* ------------------------------------------------------------------ */
/* Ressources                                                          */
/* ------------------------------------------------------------------ */

export const resource = pgTable(
  "resource",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Nom saisi par l'officier ; sert de repli quand le nom traduit est inconnu. */
    name: text("name").notNull(),
    /** Nom officiel de l'objet en français et en anglais (base d'objets Blizzard). */
    nameFr: text("name_fr"),
    nameEn: text("name_en"),
    /** Identifiant d'objet Wowhead, pour l'infobulle ; null si l'objet n'y figure pas. */
    itemId: integer("item_id"),
    /** Nom d'icône Wowhead et qualité (0 à 7), repris de la suggestion choisie. */
    itemIcon: text("item_icon"),
    itemQuality: smallint("item_quality"),
    /**
     * Classe et sous-classe WoW de l'objet (ex. Consommable › Potion), noms en français et en anglais.
     * Renseignées automatiquement depuis la base d'objets ; null si inconnues.
     */
    itemClass: smallint("item_class"),
    itemSubclass: smallint("item_subclass"),
    classNameFr: text("class_name_fr"),
    classNameEn: text("class_name_en"),
    subclassNameFr: text("subclass_name_fr"),
    subclassNameEn: text("subclass_name_en"),
    note: text("note"),
    /** Quantité souhaitée ; null si non précisée ou si « un maximum ». */
    quantity: integer("quantity"),
    /** « Un maximum » : quantité indéfinie. */
    quantityMax: boolean("quantity_max").notNull().default(false),
    sortOrder: integer("sort_order").notNull().default(0),
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [
    index("resource_category_idx").on(t.itemClass, t.itemSubclass),
    check("resource_item_id_ck", sql`${t.itemId} is null or ${t.itemId} > 0`),
    check(
      "resource_item_icon_ck",
      sql`${t.itemIcon} is null or ${t.itemIcon} ~ '^[a-z0-9_-]{1,80}$'`,
    ),
    check(
      "resource_item_quality_ck",
      sql`${t.itemQuality} is null or ${t.itemQuality} between 0 and 7`,
    ),
    check(
      "resource_item_class_ck",
      sql`num_nulls(${t.itemClass}, ${t.itemSubclass}, ${t.classNameFr}, ${t.classNameEn}, ${t.subclassNameFr}, ${t.subclassNameEn}) in (0, 6)`,
    ),
    check(
      "resource_quantity_ck",
      sql`(${t.quantity} is null or ${t.quantity} between 1 and 9999) and not (${t.quantityMax} and ${t.quantity} is not null)`,
    ),
  ],
);

/* ------------------------------------------------------------------ */
/* Audit                                                               */
/* ------------------------------------------------------------------ */

export const auditLog = pgTable(
  "audit_log",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    actorId: text("actor_id"),
    action: text("action").notNull(),
    targetType: text("target_type"),
    targetId: text("target_id"),
    before: jsonb("before"),
    after: jsonb("after"),
    ipHash: text("ip_hash"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("audit_log_actor_idx").on(t.actorId),
    index("audit_log_created_idx").on(t.createdAt),
  ],
);

/* ------------------------------------------------------------------ */
/* Réglages du site et RGPD                                            */
/* ------------------------------------------------------------------ */

/** Réglages modifiables depuis le site (ex. e-mail de contact), par clé. */
export const siteSetting = pgTable("site_setting", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedBy: text("updated_by").references(() => user.id, { onDelete: "set null" }),
  ...timestamps,
});

/**
 * Empreintes (HMAC) des identifiants Discord bannis : seule trace gardée d'un banni dont le
 * compte est effacé, pour l'empêcher de revenir. Aucune autre donnée personnelle.
 */
export const bannedIdentity = pgTable("banned_identity", {
  fingerprint: text("fingerprint").primaryKey(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
