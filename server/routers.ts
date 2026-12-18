import { reviewTrackingRouter } from "./review-tracking-router";
import { reviewBridgeRouter } from "./review-bridge-router";
import Stripe from "stripe";
import { reviewStudioRouter } from "./review-studio-router";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { buildNextWarEntries } from "../shared/next-war";
import { createPickedNotification } from "../shared/picked-notification";
import { COOKIE_NAME, ONE_YEAR_MS } from "@shared/const";
import { getSessionCookieOptions } from "./_core/cookies";
import { sdk } from "./_core/sdk";
import { systemRouter } from "./_core/systemRouter";
import { publicProcedure, protectedProcedure, router } from "./_core/trpc";
import { TRPCError } from "@trpc/server";
import { executeReviewTransport, mutateReviewQueue } from "./review-transport";
import { getReviewIdentity } from "./review-submission-identity";
import { assertReviewSubmissionAllowance, createLimitedReviewSubmission } from "./review-submission-limit";
import { reviewSubmissionRouter } from "./review-submission-router";
import { eq, and, inArray, desc, asc, ne, gte, lt, sql } from "drizzle-orm";
import { reviewSubmissions } from "../drizzle/schema";
import { storagePut, storageGetSignedUrl } from "./storage";
import { validateFreeShippingPromoCode } from "./promo-codes";
import { getMusicLinkMetadata } from "./music-link-metadata";
import { geocodeStudioAddress } from "./studio-geocode";
import { getSkipLinePriceCents, getSkipLineLabel } from "./skip-payments";
import { getPromoPackagePriceCents, getPromoPackageLabel } from "./promo-payments";
import { getMusicReviewSessionLimitMessage, MUSIC_REVIEW_PAID_OPTIONS, hasManualPaymentProof } from "../shared/music-review-paywall";
import { reviewAudioMimeSchema, sanitizePublicReviewSubmission, validateReviewAudioReference, validateReviewAudioUpload } from "./review-payment-proof";
import { STANDARD_DAILY_SKIP_VOTE_LIMIT, getDailySkipVotesRemaining, getUtcCalendarDayWindow, hasUnlimitedReviewSkipAccess } from "../shared/review-skip-entitlement";
import { REVIEW_PLUS_BILLING_CYCLE_LINE_SKIPS, REVIEW_PLUS_MONTHLY_PRICE_CENTS } from "../shared/review-plus-entitlement";
import { normalizeStudioInput } from "./studio-input";
import { buildWheelCatalogueSong } from "../shared/wheel-catalogue";
import {
  getReviewQueueSnapshot, getQueueSubmissions, getTodaySubmissionCount, getReviewedSubmissions, addSubmission, updateSubmissionStatus, completeReviewSubmission,
  approveReviewPayment, confirmSkipPayment, requeueSubmission, reorderQueueSubmissions, getQueueState, setCurrentPlaying, setLiveStatus, setLiveReviewPlaybackState,
  getActiveArtistOfWeek, getAllArtistsOfWeek, upsertArtistOfWeek,
  getActiveWheelEntries, getAllWheelEntries, addWheelEntry,
  updateWheelEntryStatus, confirmWheelPayment, getUserWheelEntries,
  getSetting, setSetting, getAllSettings,
  getChatMessages, deleteChatMessage,
  createBattleRecord, deleteBattleRecord, getAllBattleRecords, getArtistStats,
  getBattleLeaderboard, getBattleRecordsByArtistName,
  addUserSong, addUserSongIfMissing, getUserSongs, deleteUserSong, updateUserSongVisibility,
  getArtistProfile, updateUserProfile, getUserById,
  getLinkPageByUserId, getLinkPageBySlug, getPublicLinkPageBySlug, getLinkPageById, getAllLinkPages,
  recordLinkAnalyticsEvent, getLinkAnalytics,
  createLinkPage, updateLinkPage, deleteLinkPage,
  createLinkItem, updateLinkItem, deleteLinkItem, reorderLinkItems,
  getAllUsers, getAllUsersPage, setUserRole,
  getSubmissionsByArtistName, getPublicSongsByArtistName, getLifetimeStats,
  getActiveBattle, setActiveBattle, updateActiveBattleStatus, clearBattleVotes,
  castVote, getVoteResults, getUserVote,
  castSongReaction, getSongReactionCounts, getUserSongReaction,
  applyAsJudge, getPendingJudgeApplications, reviewJudgeApplication, getUserJudgeApplication,
  getRelevantUsers, getPlayersWithStats, fullWarReset, getCurrentWarSession,
  getLiveRadioState, getLiveRadioQueue, addToLiveRadioQueue, removeFromLiveRadioQueue,
  clearLiveRadioQueue, setLiveRadioCurrentTrack, setLiveRadioPaused, stopLiveRadio,
  getForumPosts, getForumPostById, createForumPost, deleteForumPost,
  getForumComments, createForumComment, deleteForumComment,
  reactToForumItem, getForumReactionCounts, getUserForumReactions,
  searchUsers, searchSongs,
  getCombinedLeaderboard, getLeaderboardCities,
  getWheelSpinState, setWheelSpinState, clearWheelSpinState,
  createModerationLog, getModerationLogs,
  banUser, unbanUser,
  getSkipLineOrders, getWheelPaidOrders,
  getAdminAnalytics, getPublicActivityFeed,
  deleteUser, resetAllStats, resetAllSubmissions,
  addWheelOfNamesEntry, getWheelOfNamesEntries, getUserWheelOfNamesEntry,
  clearWheelOfNamesEntries, getLastWheelOfNamesWinner, createWheelOfNamesSpin,
  getTodaysWheelOfNamesSpin, createWheelOfNamesPaidEntryRequest,
  getPendingWheelOfNamesPaidEntries, confirmWheelOfNamesPaidEntry,
  removeWheelOfNamesEntry,
  trackPageView, upsertActiveSession, pruneStaleActiveSessions, getSiteStats,
  setAccountLabels, setAccountLabelsAdmin, USER_SELECTABLE_LABELS, ALL_LABELS,
  getDb, ensureUserReferralCode, getUserReferralStatus, acceptUserReferralCode, getUserByUsername, createLocalUser,
  createJudgeBroadcast, getActiveJudgeBroadcasts, getJudgeBroadcast, endJudgeBroadcast, completeAndAdvanceReviewQueue,
  getUserDailySpin, recordDailySpin, getAllDailySpins, getUserSpinHistory, getTodayEST,
  getUserLineSkipCredits, grantLineSkipCredits, useLineSkipCredit,
  confirmPaidSubmission,
  getOrCreateActiveMusicReviewSession, endActiveMusicReviewSession, countUserSubmissionsInActiveSession,
  getAllMerchProducts, getMerchProductById, addMerchProduct, updateMerchProduct,
  getUserCartItems, addCartItem, updateCartItem, removeCartItem, clearUserCart,
  createOrder, getOrderById, getOrderByStripeSessionId, getUserOrders, updateOrderStatus,
  getShopProducts, getShopProductById, getShopProductBySlug,
  getApprovedShopProductReviews, getShopProductReviewByUser, userHasCompletedOrderForProduct,
  createShopProductReview, listShopProductReviewsForAdmin, updateShopProductReviewStatus,
  createShopProduct, updateShopProduct, softDeleteShopProduct,
  getShopProductImages, addShopProductImage, deleteShopProductImage, updateShopProductImageOrder, updateShopProductImageMetadata,
  getShopVariants, upsertShopVariant, deleteShopVariantsByProduct, getShopVariantInventory,
  getAllArticles, getArticleBySlug, getArticleById, generateSlug, getArticleComments, createArticleComment, hideArticleComment,
} from "./db";
import { users, liveStreams, giftTypes, gifts, coinPurchases, coinBalances, musicReviewSessions, reviewPlusMemberships, reviewJudgeInvites, reviewSkipVotes, reviewSubmissions as reviewSubmissionsTable, liveRewards, fireVoteBalances, fireVoteConversions, walletTransactions, economyConfig, coinPackages, creatorCashouts, fraudLogs, notifications, judgeStreams, queueState, shopProducts, goldenWheelOrders, wheelEligibility, wheelSpins, wheelPrizes, marketplaceBeats, beatLicenses, beatSales, beatContracts, beatProducerMemberships, beatProTrialInvites, beatProTrialRedemptions, beatPayoutRequests, beatWalletAdjustments, beatProducerDirectPaymentMethods, beatDirectPayments, articles } from "../drizzle/schema";
import {
  generateRoomName, generateStreamerToken, generateViewerToken,
  deleteRoom, getRoomParticipantCount,
  createRtmpIngress, deleteIngress, getIngressStatus,
} from "./livekit";
import { ENV } from "./_core/env";
import { hashPassword, normalizeUsername, validatePassword, verifyPassword } from "./password-auth";
import { normalizeArticleCatalogLinks } from "./article-media";
import { parsePastedArticleLinks } from "@shared/article-links";
import { desc as drizzleDesc } from "drizzle-orm";
import {
  awardXP, getAllRewards, getRewardById, createReward, updateReward,
  getUserRewards, getPublicUserRewards, adminGrantReward, adminRevokeReward,
  claimReward, getRewardLogs, getUserBadges, adminGrantBadge, adminRemoveBadge,
  adminSetXP, getRewardsWithProgress, getUserRewardStats, checkAndUnlockRewards,
  ARTIST_LEVELS, FAN_LEVELS, getArtistLevelInfo, getFanLevelInfo, getNextArtistLevel,
  updateStreak,
} from "./rewards";
import { fetchInstagramPosts, fetchInstagramProfile, type InstagramFeedPost, type InstagramProfileStats } from "./instagram-feed";
import { broadcastSiteAnnouncement, type SiteAnnouncement } from "./site-announcement";
import { BEAT_LICENSE_CODES, BEAT_PRO_ANNUAL_PRICE_CENTS, BEAT_PRO_MONTHLY_PRICE_CENTS, BEAT_PRO_TRIAL_DAYS, FREE_PRODUCER_UPLOAD_LIMIT, calculateBeatSaleSplit, createBeatLicenseTerms, parseBeatLicenseTerms } from "../shared/beat-marketplace";
import { getActiveBeatProducerMembership, getBeatProducerPlan, fulfillBeatSaleFromCheckoutSession, fulfillDirectBeatSale, getProducerSettlementLedger, updateBeatProducerSubscription } from "./beat-marketplace-service";
import { BEAT_PREVIEW_TAG_SOURCES, DEFAULT_BEAT_PREVIEW_TAGS, downloadPreviewTag, type BeatPreviewTagSource } from "./beat-audio-preview";
import { invokeLLM } from "./_core/llm";
import { fetchYouTubeMetadata, fetchYouTubeChannelVideos, parseYouTubeUrl } from "./youtube-import";
import { getChatGPTActionApiKey, getMcpApiKey, rotateMcpApiKey } from "./chatgpt-action";

// --- Instagram feed cache (5 min TTL) ------------------------
let igCache: { posts: InstagramFeedPost[]; fetchedAt: number } | null = null;
const CACHE_TTL_MS = 5 * 60 * 1000;
const FOLLOWER_COUNT_REFRESH_MS = 7 * 24 * 60 * 60 * 1000;
const INITIAL_FOLLOWER_COUNT = 47_700;
let igProfileCache: { profile: InstagramProfileStats; fetchedAt: number } = {
  profile: { username: "murdermittenmedia", followersCount: INITIAL_FOLLOWER_COUNT },
  fetchedAt: 0,
};

const adminProcedure = protectedProcedure.use(({ ctx, next }) => {
  if (ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN" });
  return next({ ctx });
});

const SITE_ANNOUNCEMENT_SETTING = "site_announcement";

const siteAnnouncementInput = z.object({
  title: z.string().trim().min(1).max(96),
  message: z.string().trim().min(1).max(360),
  actionLabel: z.string().trim().max(40).optional().nullable(),
  actionUrl: z.string().trim().max(512).optional().nullable(),
});

const beatLicenseInput = z.object({
  code: z.enum(BEAT_LICENSE_CODES),
  name: z.string().trim().min(2).max(96).optional(),
  // A producer may set a non-exclusive lease to $0 for a legitimate free
  // release or to test the protected delivery and agreement flow.
  priceCents: z.number().int().min(0).max(1_000_000),
  includesStems: z.boolean().optional(),
  distributionLimit: z.number().int().min(1).max(100_000_000).nullable().optional(),
  videoLimit: z.number().int().min(1).max(10_000).nullable().optional(),
  monetizedViewLimit: z.number().int().min(1).max(5_000_000_000).nullable().optional(),
  customTerms: z.string().trim().max(2_000).nullable().optional(),
});

const beatPreviewTagInput = z.object({
  source: z.enum(BEAT_PREVIEW_TAG_SOURCES).default("none"),
  atSeconds: z.number().int().min(0).max(29).default(0),
  customName: z.string().max(255).optional(),
  customBase64: z.string().optional(),
  customMimeType: z.enum(["audio/mpeg", "audio/wav", "audio/mp4", "audio/x-m4a"]).optional(),
});

const beatDirectPaymentProvider = z.enum(["cashapp", "paypal", "zelle", "venmo", "apple_pay", "chime", "other"]);
const beatDirectPaymentMethodInput = z.object({
  provider: beatDirectPaymentProvider,
  isActive: z.boolean(),
  destination: z.string().trim().max(512),
  instructions: z.string().trim().max(512).optional(),
});

const PLATFORM_BEAT_PAYMENT_DESTINATIONS = {
  cashapp: { destination: "$MittenMedia", instructions: "Send the exact license amount, then enter the Cash App confirmation in the next step." },
  paypal: { destination: "@MurderMittenPromo", instructions: "Send the exact license amount, then enter the PayPal confirmation in the next step." },
  apple_pay: { destination: "(313) 420-9004", instructions: "Send the exact license amount by Apple Pay, then enter the payment note in the next step." },
  chime: { destination: "DM @murdermittenmedia for Chime payment details", instructions: "Get the destination from the team, send the exact license amount, then enter the confirmation in the next step." },
} as const;
type PlatformBeatPaymentProvider = keyof typeof PLATFORM_BEAT_PAYMENT_DESTINATIONS;
const platformBeatPaymentProvider = z.enum(["cashapp", "paypal", "apple_pay", "chime"]);

const audioMimeTypeForName = (name: string) => {
  if (/\.wav$/i.test(name)) return "audio/wav";
  if (/\.(m4a|mp4)$/i.test(name)) return "audio/mp4";
  return "audio/mpeg";
};

async function resolveBeatPreviewTag({
  userId,
  tag,
  existingCustomTag,
}: {
  userId: number;
  tag: z.infer<typeof beatPreviewTagInput>;
  existingCustomTag?: { key: string | null; url: string | null };
}) {
  const source = tag.source as BeatPreviewTagSource;
  if (source === "none") return { source, fileKey: null, fileUrl: null, atSeconds: 0, renderTag: null };
  if (source !== "custom") {
    const selected = DEFAULT_BEAT_PREVIEW_TAGS[source];
    return {
      source,
      fileKey: selected.key,
      fileUrl: selected.url,
      atSeconds: tag.atSeconds,
      renderTag: { audio: await downloadPreviewTag(selected.key), mimeType: selected.mimeType, atSeconds: tag.atSeconds },
    };
  }
  let key = existingCustomTag?.key ?? null;
  let url = existingCustomTag?.url ?? null;
  let audio: Buffer;
  let mimeType = tag.customMimeType || (key ? audioMimeTypeForName(key) : "audio/mpeg");
  if (tag.customBase64) {
    audio = Buffer.from(tag.customBase64, "base64");
    if (audio.length > 3 * 1024 * 1024) throw new TRPCError({ code: "PAYLOAD_TOO_LARGE", message: "Custom preview tags must be under 3MB." });
    if (!tag.customName || !tag.customMimeType) throw new TRPCError({ code: "BAD_REQUEST", message: "Choose a valid MP3, WAV, or M4A custom tag." });
    const extension = tag.customName.split(".").pop()?.toLowerCase() || "mp3";
    const stored = await storagePut(`beat-marketplace/${userId}/tags/${Date.now()}-preview-tag.${extension}`, audio, tag.customMimeType);
    key = stored.key;
    url = stored.url;
    mimeType = tag.customMimeType;
  } else {
    if (!key || !url || !key.startsWith(`beat-marketplace/${userId}/tags/`)) throw new TRPCError({ code: "BAD_REQUEST", message: "Upload a custom preview tag before using it." });
    audio = await downloadPreviewTag(key);
  }
  return { source, fileKey: key, fileUrl: url, atSeconds: tag.atSeconds, renderTag: { audio, mimeType, atSeconds: tag.atSeconds } };
}

async function requireBeatPro(userId: number, feature: string) {
  const plan = await getBeatProducerPlan(userId);
  if (!plan.isPro) {
    throw new TRPCError({ code: "FORBIDDEN", message: `${feature} is available with Beat Pro ($10/month or $50/year).` });
  }
  return plan;
}

async function ensureProducerAccountLabel(userId: number) {
  const db = await getDb();
  if (!db) return;
  const [user] = await db.select({ accountLabels: users.accountLabels }).from(users).where(eq(users.id, userId)).limit(1);
  const labels = user?.accountLabels ? (() => {
    try {
      const parsed = JSON.parse(user.accountLabels);
      return Array.isArray(parsed) ? parsed.filter((label): label is string => typeof label === "string") : [];
    } catch { return []; }
  })() : [];
  if (!labels.includes("producer")) {
    await db.update(users).set({ accountLabels: JSON.stringify(Array.from(new Set([...labels, "producer"]))) }).where(eq(users.id, userId));
  }
}

function isSafeSiteAnnouncementUrl(value: string) {
  return /^\/(?!\/)/.test(value) || /^https?:\/\//i.test(value);
}

function parseSiteAnnouncement(raw: string | null): SiteAnnouncement | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<SiteAnnouncement>;
    if (typeof parsed.title !== "string" || typeof parsed.message !== "string" || typeof parsed.publishedAt !== "number") {
      return null;
    }
    const actionUrl = typeof parsed.actionUrl === "string" && parsed.actionUrl.trim() && isSafeSiteAnnouncementUrl(parsed.actionUrl.trim())
      ? parsed.actionUrl.trim()
      : null;
    return {
      title: parsed.title,
      message: parsed.message,
      actionLabel: actionUrl && typeof parsed.actionLabel === "string" && parsed.actionLabel.trim() ? parsed.actionLabel : null,
      actionUrl,
      publishedAt: parsed.publishedAt,
    };
  } catch {
    return null;
  }
}

// ═══════════════════════════════════════════════════════════════════════════════
// STUDIOS ROUTER
// ═══════════════════════════════════════════════════════════════════════════════

import {
  createStudio, updateStudio, deleteStudio, getStudioById, getAllStudios, getStudiosByLocation,
  createStudioReview, getStudioReviews, deleteStudioReview, approveStudioReview,
} from "./db";

const studiosRouter = router({
  // Public procedures
  geocode: publicProcedure
    .input(z.object({ query: z.string().min(3) }))
    .mutation(async ({ input }) => geocodeStudioAddress(input.query)),

  getAll: publicProcedure
    .query(async () => {
      return getAllStudios();
    }),

  getById: publicProcedure
    .input(z.object({ id: z.number() }))
    .query(async ({ input }) => {
      return getStudioById(input.id);
    }),

  search: publicProcedure
    .input(z.object({ query: z.string() }))
    .query(async ({ input }) => {
      if (!input.query.trim()) return getAllStudios();
      return getStudiosByLocation(input.query);
    }),

  getReviews: publicProcedure
    .input(z.object({ studioId: z.number() }))
    .query(async ({ input }) => {
      return getStudioReviews(input.studioId);
    }),

  createReview: publicProcedure
    .input(z.object({
      studioId: z.number(),
      rating: z.number().min(1).max(5),
      title: z.string().min(1),
      reviewText: z.string().min(1),
      guestName: z.string().optional(),
      guestEmail: z.string().email().optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      return createStudioReview({
        studioId: input.studioId,
        userId: ctx.user?.id,
        rating: input.rating,
        title: input.title,
        reviewText: input.reviewText,
        guestName: input.guestName,
        guestEmail: input.guestEmail,
        isApproved: !input.guestName, // Auto-approve logged-in users
      });
    }),

  // Admin procedures
  create: protectedProcedure
    .input(z.object({
      studioName: z.string().nullish(),
      location: z.string().nullish(),
      latitude: z.string().nullish(),
      longitude: z.string().nullish(),
      engineers: z.string().nullish(),
      contactInfo: z.string().nullish(),
      instagramHandle: z.string().nullish(),
      twitterHandle: z.string().nullish(),
      facebookUrl: z.string().nullish(),
      websiteUrl: z.string().nullish(),
      youtubeChannel: z.string().nullish(),
      tiktokHandle: z.string().nullish(),
      description: z.string().nullish(),
      imageUrl: z.string().nullish(),
    }))
    .mutation(async ({ input, ctx }) => {
      if (ctx.user?.role !== "admin") throw new TRPCError({ code: "FORBIDDEN" });
      const normalized = normalizeStudioInput(input);
      const geocoded = normalized.location && (!normalized.latitude || !normalized.longitude)
        ? await geocodeStudioAddress(normalized.location)
        : [];
      const firstMatch = geocoded[0];
      return createStudio({
        ...normalized,
        latitude: normalized.latitude || firstMatch?.lat || "",
        longitude: normalized.longitude || firstMatch?.lng || "",
      });
    }),

  update: protectedProcedure
    .input(z.object({
      id: z.number(),
      studioName: z.string().optional(),
      location: z.string().optional(),
      latitude: z.string().optional(),
      longitude: z.string().optional(),
      engineers: z.string().optional(),
      contactInfo: z.string().optional(),
      instagramHandle: z.string().optional(),
      twitterHandle: z.string().optional(),
      facebookUrl: z.string().optional(),
      websiteUrl: z.string().optional(),
      youtubeChannel: z.string().optional(),
      tiktokHandle: z.string().optional(),
      description: z.string().optional(),
      imageUrl: z.string().optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      if (ctx.user?.role !== "admin") throw new TRPCError({ code: "FORBIDDEN" });
      const { id, ...data } = input;
      return updateStudio(id, data);
    }),

  delete: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input, ctx }) => {
      if (ctx.user?.role !== "admin") throw new TRPCError({ code: "FORBIDDEN" });
      await deleteStudio(input.id);
      return { success: true };
    }),

  approveReview: protectedProcedure
    .input(z.object({ reviewId: z.number() }))
    .mutation(async ({ input, ctx }) => {
      if (ctx.user?.role !== "admin") throw new TRPCError({ code: "FORBIDDEN" });
      await approveStudioReview(input.reviewId);
      return { success: true };
    }),

  deleteReview: protectedProcedure
    .input(z.object({ reviewId: z.number() }))
    .mutation(async ({ input, ctx }) => {
      if (ctx.user?.role !== "admin") throw new TRPCError({ code: "FORBIDDEN" });
      await deleteStudioReview(input.reviewId);
      return { success: true };
    }),
});

export const appRouter = router({
  reviewStudio: reviewStudioRouter,
  activity: router({
    getRecent: publicProcedure.input(z.object({ limit: z.number().int().min(1).max(12).default(8) }).optional()).query(async ({ input }) => getPublicActivityFeed(input?.limit ?? 8)),
  }),
  system: systemRouter,
  auth: router({
    me: publicProcedure.query(async (opts) => {
      // Trigger daily streak + XP on each login check (non-blocking)
      if (opts.ctx.user) {
        updateStreak(opts.ctx.user.id).then(streakDays => {
          if (streakDays > 0) {
            awardXP(opts.ctx.user!.id, "daily_streak", { amount: 10 * streakDays }).catch(() => {});
            awardXP(opts.ctx.user!.id, "daily_login").catch(() => {});
          }
        }).catch(() => {});
      }
      if (!opts.ctx.user) return null;
      const { passwordHash: _passwordHash, ...safeUser } = opts.ctx.user;
      return safeUser;
    }),
    register: publicProcedure
      .input(z.object({
        username: z.string().trim().min(3).max(64).regex(/^[a-zA-Z0-9_]+$/, "Use letters, numbers, and underscores only."),
        password: z.string().min(8).max(128),
        name: z.string().trim().max(128).optional(),
        email: z.string().trim().email().max(320).optional(),
      }))
      .mutation(async ({ input, ctx }) => {
        const username = normalizeUsername(input.username);
        const passwordError = validatePassword(input.password);
        if (passwordError) throw new TRPCError({ code: "BAD_REQUEST", message: passwordError });
        if (await getUserByUsername(username)) {
          throw new TRPCError({ code: "CONFLICT", message: "That username is already taken." });
        }
        let user;
        try {
          user = await createLocalUser({ username, passwordHash: hashPassword(input.password), name: input.name || username, email: input.email });
        } catch (error: any) {
          if (String(error?.message ?? "").toLowerCase().includes("duplicate")) {
            throw new TRPCError({ code: "CONFLICT", message: "That username is already taken." });
          }
          throw error;
        }
        if (!user) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Could not create your account." });
        const sessionToken = await sdk.createSessionToken(user.openId, { name: user.name ?? username, expiresInMs: ONE_YEAR_MS });
        ctx.res.cookie(COOKIE_NAME, sessionToken, { ...getSessionCookieOptions(ctx.req), maxAge: ONE_YEAR_MS });
        return { success: true } as const;
      }),
    login: publicProcedure
      .input(z.object({ username: z.string().trim().min(1).max(64), password: z.string().min(1).max(128) }))
      .mutation(async ({ input, ctx }) => {
        const user = await getUserByUsername(input.username);
        if (!user?.passwordHash || !verifyPassword(input.password, user.passwordHash)) {
          throw new TRPCError({ code: "UNAUTHORIZED", message: "Username or password is incorrect." });
        }
        if (user.isBanned) throw new TRPCError({ code: "FORBIDDEN", message: "This account is currently restricted." });
        const sessionToken = await sdk.createSessionToken(user.openId, { name: user.name ?? user.username ?? "", expiresInMs: ONE_YEAR_MS });
        ctx.res.cookie(COOKIE_NAME, sessionToken, { ...getSessionCookieOptions(ctx.req), maxAge: ONE_YEAR_MS });
        return { success: true } as const;
      }),
    logout: publicProcedure.mutation(({ ctx }) => {
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
      return { success: true } as const;
    }),
  }),

  // -- User Profile ---------------------------------------------
  profile: router({
    // Update own profile (artist name + IG handle + city)
    update: protectedProcedure
      .input(z.object({
        artistName: z.string().min(1).max(128),
        instagramHandle: z.string().max(64).optional(),
        city: z.string().max(128).optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        await updateUserProfile(ctx.user.id, {
          artistName: input.artistName,
          instagramHandle: input.instagramHandle,
          city: input.city,
        });
        return { success: true };
      }),

    // Set own account type label (user-selectable options only)
    setLabels: protectedProcedure
      .input(z.object({
        labels: z.array(z.enum(["fan", "artist", "producer", "videographer", "blogger", "brand_owner", "audio_engineer"])),
      }))
      .mutation(async ({ ctx, input }) => {
        await setAccountLabels(ctx.user.id, input.labels);
        return { success: true };
      }),

    // Get own full profile
    me: protectedProcedure.query(async ({ ctx }) => {
      return getArtistProfile(ctx.user.id);
    }),

    // Referral code and one-time referral acceptance. Analytics referrers are intentionally unrelated.
    getReferralStatus: protectedProcedure.query(async ({ ctx }) => {
      await ensureUserReferralCode(ctx.user.id);
      return getUserReferralStatus(ctx.user.id);
    }),

    acceptReferral: protectedProcedure
      .input(z.object({ code: z.string().trim().min(8).max(16) }))
      .mutation(async ({ ctx, input }) => {
        try {
          const result = await acceptUserReferralCode(ctx.user.id, input.code);
          await awardXP(result.inviterId, "referral", {
            metadata: { referredUserId: ctx.user.id, code: input.code.trim().toUpperCase() },
          });
          const db = await getDb();
          if (db) {
            await db.insert(notifications).values({
              userId: result.inviterId,
              type: "referral_accepted",
              title: "Referral accepted",
              body: `${ctx.user.artistName || ctx.user.name || "A new member"} joined through your referral code. +100 XP awarded.`,
              link: `/profile/${ctx.user.id}`,
              metadata: JSON.stringify({ referredUserId: ctx.user.id, reward: 100 }),
            });
          }
          return { success: true, inviterName: result.inviterName };
        } catch (error) {
          throw new TRPCError({ code: "BAD_REQUEST", message: error instanceof Error ? error.message : "Unable to accept referral" });
        }
      }),

    // Get any artist's public profile by userId
    getById: publicProcedure
      .input(z.object({ userId: z.number() }))
      .query(async ({ input }) => {
        return getArtistProfile(input.userId);
      }),

    // Get artist stats + battles by artist name (for non-registered artists)
    getByName: publicProcedure
      .input(z.object({ artistName: z.string() }))
      .query(async ({ input }) => {
        return getArtistStats(input.artistName);
      }),

    // Get all review submissions for the current user (profile history)
    getSubmissions: protectedProcedure.query(async ({ ctx }) => {
      const profile = await getArtistProfile(ctx.user.id);
      const name = profile?.artistName ?? ctx.user.name ?? "";
      if (!name) return [];
      return getSubmissionsByArtistName(name);
    }),

    // Get lifetime stats for the current user
    getStats: protectedProcedure.query(async ({ ctx }) => {
      const profile = await getArtistProfile(ctx.user.id);
      const name = profile?.artistName ?? ctx.user.name ?? "";
      if (!name) return { totalSubmissions: 0, totalFire: 0, totalTrash: 0, reviewed: 0, totalWins: 0 };
      return getLifetimeStats(name);
    }),

    // Get lifetime stats for any user by userId (public — for visiting profiles)
    getStatsByUserId: publicProcedure
      .input(z.object({ userId: z.number() }))
      .query(async ({ input }) => {
        const profile = await getArtistProfile(input.userId);
        if (!profile) return { totalSubmissions: 0, totalFire: 0, totalTrash: 0, reviewed: 0, totalWins: 0 };
        const name = profile.artistName ?? "";
        if (!name) return { totalSubmissions: 0, totalFire: 0, totalTrash: 0, reviewed: 0, totalWins: 0 };
        return getLifetimeStats(name);
      }),

    // Upload profile picture (base64 image, max ~4MB)
    uploadAvatar: protectedProcedure
      .input(z.object({
        base64: z.string().max(6_000_000), // ~4MB base64
        mimeType: z.enum(["image/jpeg", "image/png", "image/webp", "image/gif"]),
      }))
      .mutation(async ({ ctx, input }) => {
        const { storagePut } = await import("./storage");
        const buffer = Buffer.from(input.base64, "base64");
        const ext = input.mimeType.split("/")[1];
        const key = `avatars/user-${ctx.user.id}-${Date.now()}.${ext}`;
        const { url } = await storagePut(key, buffer, input.mimeType);
        await updateUserProfile(ctx.user.id, { avatarUrl: url });
        return { avatarUrl: url };
      }),
  }),

  // -- Song Catalogue -------------------------------------------
  songs: router({
    // Get own songs (including private)
    mine: protectedProcedure.query(async ({ ctx }) => {
      return getUserSongs(ctx.user.id, true);
    }),

    // Get public songs for any user
    byUser: publicProcedure
      .input(z.object({ userId: z.number() }))
      .query(async ({ input }) => {
        return getUserSongs(input.userId, false);
      }),

    // Get public songs for artists referenced by name without a linked user ID
    byArtistName: publicProcedure
      .input(z.object({ artistName: z.string().min(1).max(128) }))
      .query(async ({ input }) => getPublicSongsByArtistName(input.artistName)),

    // Add a song via external URL (YouTube only)
    addExternal: protectedProcedure
      .input(z.object({
        title: z.string().min(1).max(128),
        artistName: z.string().min(1).max(128),
        externalUrl: z.string().url().max(512),
        genre: z.string().max(64).optional(),
        isPublic: z.boolean().default(true),
      }))
      .mutation(async ({ ctx, input }) => {
        await addUserSong({
          userId: ctx.user.id,
          title: input.title,
          artistName: input.artistName,
          externalUrl: input.externalUrl,
          genre: input.genre ?? null,
          isPublic: input.isPublic,
        });
        awardXP(ctx.user.id, "song_upload").catch(() => {});
        return { success: true };
      }),

    // Upload audio file (base64 encoded, max ~10MB)
    uploadAudio: protectedProcedure
      .input(z.object({
        title: z.string().min(1).max(128),
        artistName: z.string().min(1).max(128),
        genre: z.string().max(64).optional(),
        isPublic: z.boolean().default(true),
        fileName: z.string(),
        fileBase64: z.string(), // base64 encoded audio
        mimeType: z.string().default("audio/mpeg"),
      }))
      .mutation(async ({ ctx, input }) => {
        // Decode base64 and upload to S3
        const buffer = Buffer.from(input.fileBase64, "base64");
        if (buffer.length > 15 * 1024 * 1024) {
          throw new TRPCError({ code: "PAYLOAD_TOO_LARGE", message: "File must be under 15MB" });
        }
        const ext = input.fileName.split(".").pop() || "mp3";
        const key = `songs/${ctx.user.id}/${Date.now()}-${input.title.replace(/[^a-z0-9]/gi, "_")}.${ext}`;
        const { url } = await storagePut(key, buffer, input.mimeType);
        await addUserSong({
          userId: ctx.user.id,
          title: input.title,
          artistName: input.artistName,
          fileKey: key,
          fileUrl: url,
          genre: input.genre ?? null,
          isPublic: input.isPublic,
        });
        awardXP(ctx.user.id, "song_upload").catch(() => {});
        return { success: true, url, key };
      }),

    // Delete own song
    delete: protectedProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ ctx, input }) => {
        await deleteUserSong(input.id, ctx.user.id);
        return { success: true };
      }),

    // Toggle visibility
    setVisibility: protectedProcedure
      .input(z.object({ id: z.number(), isPublic: z.boolean() }))
      .mutation(async ({ ctx, input }) => {
        await updateUserSongVisibility(input.id, ctx.user.id, input.isPublic);
        return { success: true };
      }),
    // Get a direct presigned S3 URL for a user song file
    getAudioUrl: publicProcedure
      .input(z.object({ fileKey: z.string() }))
      .query(async ({ input }) => {
        const url = await storageGetSignedUrl(input.fileKey);
        return { url };
      }),
  }),

  // -- CREATE A LINK ---------------------------------------------
  linkPages: router({
    // Owner-only editor payload, including private draft pages.
    mine: protectedProcedure.query(async ({ ctx }) => {
      return getLinkPageByUserId(ctx.user.id);
    }),

    // Public pages are readable only after publication.
    publicBySlug: publicProcedure
      .input(z.object({ slug: z.string().trim().min(3).max(64) }))
      .query(async ({ input }) => {
        return getPublicLinkPageBySlug(input.slug.toLowerCase());
      }),

    trackAnalytics: publicProcedure
      .input(z.object({
        slug: z.string().trim().min(3).max(64),
        itemId: z.number().int().positive().optional(),
        eventType: z.enum(["view", "click", "presence"]),
        visitorId: z.string().trim().min(8).max(64),
        deviceType: z.enum(["desktop", "mobile", "tablet", "unknown"]).default("unknown"),
        referrerHost: z.string().trim().max(128).optional().nullable(),
      }))
      .mutation(async ({ input }) => {
        const page = await getPublicLinkPageBySlug(input.slug.toLowerCase());
        if (!page) return { tracked: false };
        if (input.itemId && !page.items.some((item) => item.id === input.itemId)) return { tracked: false };
        await recordLinkAnalyticsEvent({
          pageId: page.page.id,
          itemId: input.itemId ?? null,
          eventType: input.eventType,
          visitorId: input.visitorId,
          deviceType: input.deviceType,
          referrerHost: input.referrerHost || null,
        });
        return { tracked: true };
      }),

    analytics: protectedProcedure
      .input(z.object({ pageId: z.number().int().positive().optional(), days: z.number().int().min(1).max(90).default(30) }))
      .query(async ({ ctx, input }) => {
        const page = input.pageId ? await getLinkPageById(input.pageId) : await getLinkPageByUserId(ctx.user.id);
        if (!page) throw new TRPCError({ code: "NOT_FOUND", message: "Link page not found" });
        if (ctx.user.role !== "admin" && page.page.userId !== ctx.user.id) {
          throw new TRPCError({ code: "FORBIDDEN", message: "You can only view analytics for your own page" });
        }
        const analytics = await getLinkAnalytics(page.page.id, input.days);
        return { page: page.page, analytics };
      }),

    adminPages: adminProcedure.query(async () => getAllLinkPages()),

    enrichMusicUrl: protectedProcedure
      .input(z.object({ url: z.string().trim().min(8).max(1_024) }))
      .mutation(async ({ input }) => {
        try {
          return await getMusicLinkMetadata(input.url);
        } catch (error) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: error instanceof Error ? error.message : "Could not read metadata from this music link",
          });
        }
      }),

    create: protectedProcedure
      .input(z.object({
        slug: z.string().trim().min(3).max(64).regex(/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/).optional(),
        displayName: z.string().max(128).optional().nullable(),
        bio: z.string().max(500).optional().nullable(),
        avatarUrl: z.string().max(512).optional().nullable(),
        theme: z.string().max(32).default("midnight"),
        backgroundColor: z.string().max(32).default("#080808"),
        accentColor: z.string().max(32).default("#d10000"),
        textColor: z.string().max(32).default("#ffffff"),
        buttonColor: z.string().max(32).default("#d10000"),
        buttonStyle: z.enum(["solid", "outline", "soft", "glass"]).default("solid"),
        isPublished: z.boolean().default(false),
        showBranding: z.boolean().default(true),
      }))
      .mutation(async ({ ctx, input }) => {
        const existing = await getLinkPageByUserId(ctx.user.id);
        if (existing) throw new TRPCError({ code: "CONFLICT", message: "You already have a link page" });
        const base = (input.slug || ctx.user.artistName || ctx.user.name || `creator-${ctx.user.id}`)
          .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 56);
        const slug = input.slug ? base : `${base || "creator"}-${ctx.user.id}`.slice(0, 64);
        if (await getLinkPageBySlug(slug)) {
          throw new TRPCError({ code: "CONFLICT", message: "That link username is already taken" });
        }
        return createLinkPage({
          userId: ctx.user.id,
          slug,
          displayName: input.displayName ?? ctx.user.artistName ?? ctx.user.name ?? null,
          bio: input.bio ?? null,
          avatarUrl: input.avatarUrl ?? ctx.user.avatarUrl ?? null,
          theme: input.theme,
          backgroundColor: input.backgroundColor,
          accentColor: input.accentColor,
          textColor: input.textColor,
          buttonColor: input.buttonColor,
          buttonStyle: input.buttonStyle,
          isPublished: input.isPublished,
          showBranding: input.showBranding,
        });
      }),

    update: protectedProcedure
      .input(z.object({
        pageId: z.number().int().positive(),
        slug: z.string().trim().min(3).max(64).regex(/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/).optional(),
        displayName: z.string().max(128).optional().nullable(),
        bio: z.string().max(500).optional().nullable(),
        avatarUrl: z.string().max(512).optional().nullable(),
        theme: z.string().max(32).optional(),
        backgroundColor: z.string().max(32).optional(),
        accentColor: z.string().max(32).optional(),
        textColor: z.string().max(32).optional(),
        buttonColor: z.string().max(32).optional(),
        buttonStyle: z.enum(["solid", "outline", "soft", "glass"]).optional(),
        isPublished: z.boolean().optional(),
        showBranding: z.boolean().optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        const current = await getLinkPageByUserId(ctx.user.id);
        if (!current || current.page.id !== input.pageId) {
          throw new TRPCError({ code: "FORBIDDEN", message: "You can only edit your own link page" });
        }
        if (input.slug && input.slug !== current.page.slug) {
          const taken = await getLinkPageBySlug(input.slug.toLowerCase());
          if (taken && taken.id !== input.pageId) {
            throw new TRPCError({ code: "CONFLICT", message: "That link username is already taken" });
          }
        }
        const { pageId, ...changes } = input;
        return updateLinkPage(input.pageId, ctx.user.id, {
          ...changes,
          slug: changes.slug?.toLowerCase(),
        });
      }),

    uploadAvatar: protectedProcedure
      .input(z.object({
        pageId: z.number().int().positive(),
        base64: z.string().max(6_000_000),
        mimeType: z.enum(["image/jpeg", "image/png", "image/webp", "image/gif"]),
      }))
      .mutation(async ({ ctx, input }) => {
        const current = await getLinkPageByUserId(ctx.user.id);
        if (!current || current.page.id !== input.pageId) {
          throw new TRPCError({ code: "FORBIDDEN", message: "You can only update your own link page" });
        }
        const buffer = Buffer.from(input.base64, "base64");
        if (buffer.length > 4 * 1024 * 1024) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Avatar image must be 4MB or smaller" });
        }
        const extension = input.mimeType.split("/")[1];
        const { url } = await storagePut(`link-pages/${ctx.user.id}/avatar-${Date.now()}.${extension}`, buffer, input.mimeType);
        return updateLinkPage(input.pageId, ctx.user.id, { avatarUrl: url });
      }),

    delete: protectedProcedure
      .input(z.object({ pageId: z.number().int().positive() }))
      .mutation(async ({ ctx, input }) => {
        const result = await deleteLinkPage(input.pageId, ctx.user.id);
        if (!result.deleted) throw new TRPCError({ code: "FORBIDDEN", message: "You can only delete your own link page" });
        return result;
      }),

    addItem: protectedProcedure
      .input(z.object({
        pageId: z.number().int().positive(),
        type: z.enum(["social", "release", "custom", "header"]).default("custom"),
        title: z.string().trim().min(1).max(128),
        url: z.string().max(512).optional().nullable(),
        subtitle: z.string().max(255).optional().nullable(),
        platform: z.string().max(64).optional().nullable(),
        icon: z.string().max(64).optional().nullable(),
        thumbnailUrl: z.string().max(512).optional().nullable(),
        songId: z.number().int().positive().optional().nullable(),
        sortOrder: z.number().int().optional().default(0),
        isVisible: z.boolean().default(true),
      }))
      .mutation(async ({ ctx, input }) => {
        const page = await getLinkPageByUserId(ctx.user.id);
        if (!page || page.page.id !== input.pageId) {
          throw new TRPCError({ code: "FORBIDDEN", message: "You can only add links to your own page" });
        }
        return createLinkItem(input);
      }),

    updateItem: protectedProcedure
      .input(z.object({
        pageId: z.number().int().positive(),
        itemId: z.number().int().positive(),
        type: z.enum(["social", "release", "custom", "header"]).optional(),
        title: z.string().trim().min(1).max(128).optional(),
        url: z.string().max(512).optional().nullable(),
        subtitle: z.string().max(255).optional().nullable(),
        platform: z.string().max(64).optional().nullable(),
        icon: z.string().max(64).optional().nullable(),
        thumbnailUrl: z.string().max(512).optional().nullable(),
        songId: z.number().int().positive().optional().nullable(),
        sortOrder: z.number().int().optional(),
        isVisible: z.boolean().optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        const page = await getLinkPageByUserId(ctx.user.id);
        if (!page || page.page.id !== input.pageId) {
          throw new TRPCError({ code: "FORBIDDEN", message: "You can only edit links on your own page" });
        }
        const { pageId, itemId, ...changes } = input;
        return updateLinkItem(itemId, pageId, changes);
      }),

    deleteItem: protectedProcedure
      .input(z.object({ pageId: z.number().int().positive(), itemId: z.number().int().positive() }))
      .mutation(async ({ ctx, input }) => {
        const page = await getLinkPageByUserId(ctx.user.id);
        if (!page || page.page.id !== input.pageId) {
          throw new TRPCError({ code: "FORBIDDEN", message: "You can only delete links from your own page" });
        }
        return deleteLinkItem(input.itemId, input.pageId);
      }),

    reorder: protectedProcedure
      .input(z.object({ pageId: z.number().int().positive(), itemIds: z.array(z.number().int().positive()).min(1) }))
      .mutation(async ({ ctx, input }) => {
        const page = await getLinkPageByUserId(ctx.user.id);
        if (!page || page.page.id !== input.pageId) {
          throw new TRPCError({ code: "FORBIDDEN", message: "You can only reorder links on your own page" });
        }
        return reorderLinkItems(input.pageId, input.itemIds);
      }),
  }),

  // -- Battle Records -------------------------------------------
  battles: router({
    // All battles (public leaderboard)
    getAll: publicProcedure.query(async () => {
      return getAllBattleRecords(100);
    }),

    remove: adminProcedure
      .input(z.object({ id: z.number().int().positive() }))
      .mutation(async ({ input }) => {
        await deleteBattleRecord(input.id);
        return { success: true };
      }),

    // Leaderboard ranked by wins
    leaderboard: publicProcedure.query(async () => {
      return getBattleLeaderboard();
    }),

    // Battles for a specific artist name
    byArtist: publicProcedure
      .input(z.object({ artistName: z.string() }))
      .query(async ({ input }) => {
        return getBattleRecordsByArtistName(input.artistName);
      }),

    // Record a battle result (admin only)
    record: adminProcedure
      .input(z.object({
        roundNumber: z.number().default(1),
        winnerArtistName: z.string().min(1).max(128),
        winnerSongTitle: z.string().min(1).max(128),
        winnerSongUrl: z.string().optional(),
        winnerId: z.number().optional(),
        loserArtistName: z.string().min(1).max(128),
        loserSongTitle: z.string().min(1).max(128),
        loserSongUrl: z.string().optional(),
        loserId: z.number().optional(),
        notes: z.string().optional(),
      }))
      .mutation(async ({ input }) => {
        await createBattleRecord({
          roundNumber: input.roundNumber,
          winnerArtistName: input.winnerArtistName,
          winnerSongTitle: input.winnerSongTitle,
          winnerSongUrl: input.winnerSongUrl ?? null,
          winnerId: input.winnerId ?? null,
          loserArtistName: input.loserArtistName,
          loserSongTitle: input.loserSongTitle,
          loserSongUrl: input.loserSongUrl ?? null,
          loserId: input.loserId ?? null,
          notes: input.notes ?? null,
          battleDate: new Date(),
        });
        const battleSongs = [
          input.winnerId ? { userId: input.winnerId, title: input.winnerSongTitle, artistName: input.winnerArtistName, songUrl: input.winnerSongUrl } : null,
          input.loserId ? { userId: input.loserId, title: input.loserSongTitle, artistName: input.loserArtistName, songUrl: input.loserSongUrl } : null,
        ].filter((song): song is { userId: number; title: string; artistName: string; songUrl: string | undefined } => song !== null);
        await Promise.all(battleSongs.map(song =>
          addUserSongIfMissing(buildWheelCatalogueSong(song)).catch(error => {
            console.warn("[battles.record] Catalogue auto-link skipped:", error);
          }),
        ));
        // Award XP to winner and loser
        if (input.winnerId) awardXP(input.winnerId, "battle_win").catch(() => {});
        if (input.loserId) awardXP(input.loserId, "battle_participation").catch(() => {});
        return { success: true };
      }),
  }),

  // -- Instagram live feed --------------------------------------
  instagram: router({
    profileStats: publicProcedure.query(async () => {
      const now = Date.now();
      if (now - igProfileCache.fetchedAt < FOLLOWER_COUNT_REFRESH_MS) {
        return { ...igProfileCache.profile, fetchedAt: igProfileCache.fetchedAt, refreshIntervalMs: FOLLOWER_COUNT_REFRESH_MS };
      }
      const profile = await fetchInstagramProfile();
      if (profile) igProfileCache = { profile, fetchedAt: now };
      return { ...igProfileCache.profile, fetchedAt: igProfileCache.fetchedAt, refreshIntervalMs: FOLLOWER_COUNT_REFRESH_MS };
    }),
    feed: publicProcedure.query(async () => {
      const now = Date.now();
      if (igCache && now - igCache.fetchedAt < CACHE_TTL_MS) return igCache.posts;
      const posts = await fetchInstagramPosts({ accountHandle: "murdermittenmedia" });
      if (posts.length > 0) igCache = { posts, fetchedAt: now };
      return posts;
    }),
  }),

  // -- Review Queue ---------------------------------------------
  reviewSubmission: reviewSubmissionRouter,
  reviewTracking: reviewTrackingRouter,
  reviewBridge: reviewBridgeRouter,
  queue: router({
    getTodayCount: publicProcedure.query(async () => getTodaySubmissionCount()),
    getReviewBotSettings: publicProcedure.query(async () => {
      const [enabledRaw, frequencyRaw] = await Promise.all([
        getSetting("review_bot_enabled"),
        getSetting("review_bot_frequency"),
      ]);
      return {
        botEnabled: enabledRaw !== "false",
        botFrequency: frequencyRaw === "low" || frequencyRaw === "high" ? frequencyRaw : "normal" as const,
      };
    }),
    getJudgePanelVisibility: publicProcedure.query(async () => ({
      visible: (await getSetting("review_judge_panel_visible")) !== "false",
    })),
    setJudgePanelVisibility: adminProcedure
      .input(z.object({ visible: z.boolean() }))
      .mutation(async ({ input }) => {
        await setSetting("review_judge_panel_visible", String(input.visible));
        return { success: true as const, visible: input.visible };
      }),
    setReviewBotSettings: adminProcedure
      .input(z.object({ botEnabled: z.boolean(), botFrequency: z.enum(["low", "normal", "high"]) }))
      .mutation(async ({ input }) => {
        await Promise.all([
          setSetting("review_bot_enabled", String(input.botEnabled)),
          setSetting("review_bot_frequency", input.botFrequency),
        ]);
        return { success: true as const, ...input };
      }),
    getAll: publicProcedure.query(async ({ ctx }) => {
      const snapshot = await getReviewQueueSnapshot();
      if (ctx.user?.role === "admin") return snapshot;
      const safe = (song: (typeof snapshot.submissions)[number]) => sanitizePublicReviewSubmission(song);
      return { ...snapshot, submissions: snapshot.submissions.map(safe), currentPlaying: snapshot.currentPlaying ? safe(snapshot.currentPlaying) : null };
    }),

    // Get a direct presigned S3 URL for a queue submission audio file
    getAudioUrl: publicProcedure
      .input(z.object({ fileKey: z.string() }))
      .query(async ({ input }) => {
        const url = await storageGetSignedUrl(input.fileKey);
        return { url };
      }),

    submit: publicProcedure
      .input(z.object({
        artistName: z.string().trim().max(128).optional(),
        songTitle: z.string().min(1).max(128),
        submissionType: z.enum(["youtube", "file"]),
        youtubeUrl: z.string().optional(),
        contactInfo: z.string().max(256).optional(),
        wantsSkip: z.boolean().default(false),
        // Paid submission type — if provided, this is a 3rd+ paid submission
        paidSubmissionType: z.enum(["reentry5", "reentry10", "skip"]).optional(),
        // Payment proof for skip/paid submissions
        receiptUrl: z.string().max(512).optional(),
        paymentMethod: z.string().max(64).optional(),
      }))
      .output(z.union([
        z.object({ success: z.literal(true), isPaid: z.boolean().optional(), submissionId: z.number().int().positive() }),
        z.object({
          success: z.literal(false),
          limitReached: z.literal(true),
          message: z.string(),
          upgradeOptions: z.array(z.object({
            type: z.string(),
            price: z.number(),
            label: z.string(),
          })),
        }),
      ]))
      .mutation(async ({ ctx, input }) => {
        const identity = getReviewIdentity(ctx);
        await assertReviewSubmissionAllowance(identity);
        const queueState = await getQueueState();
        if (queueState?.playbackMode === "paid_only" && !input.paidSubmissionType) {
          throw new TRPCError({ code: "FORBIDDEN", message: "Music Review submissions are currently PAID ONLY. Complete the verified checkout before submitting." });
        }
        if (!ctx.user && !input.artistName?.trim()) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Enter an artist name for your guest submission." });
        }
        // Auto-resolve artist name from the user's registered profile
        const profile = ctx.user ? await getArtistProfile(ctx.user.id) : null;
        const artistName = input.artistName?.trim() || profile?.artistName || ctx.user?.artistName || ctx.user?.name || "Guest Artist";
        const isPaid = !!input.paidSubmissionType;
        if ((isPaid || input.receiptUrl || input.paymentMethod) && !hasManualPaymentProof(input.receiptUrl, input.paymentMethod)) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Provide Cash App or PayPal payment proof (receipt link or uploaded screenshot) for admin approval." });
        }
        // Get the active session to link this submission to it
        const session = await getOrCreateActiveMusicReviewSession();
        const submissionId = await createLimitedReviewSubmission({
          userId: ctx.user?.id ?? null,
          musicReviewSessionId: session.id,
          artistName,
          songTitle: input.songTitle,
          submissionType: input.submissionType,
          youtubeUrl: input.youtubeUrl ?? null,
          contactInfo: input.contactInfo ?? null,
          skippedLine: input.wantsSkip || input.paidSubmissionType === "skip",
          skipPaymentConfirmed: false,
          isPaidSubmission: isPaid,
          paidSubmissionType: isPaid ? (input.paidSubmissionType ?? null) : null,
          paidSubmissionConfirmed: false,
          cashappPaymentReceiptUrl: input.receiptUrl?.trim() ?? null,
          paymentMethod: input.paymentMethod ?? null,
          // Paid submissions are held as 'pending' until admin confirms payment
          status: "pending",
          position: 0,
        }, identity);
        // Auto-save to artist's music catalogue so it appears on their profile
        try {
          if (!ctx.user) return { success: true, isPaid, submissionId };
          await addUserSong({
            userId: ctx.user.id,
            title: input.songTitle,
            artistName,
            externalUrl: input.youtubeUrl ?? null,
            isPublic: true,
          });
        } catch (e) {
          console.warn("[queue.submit] Failed to auto-save to catalogue:", e);
        }
        // Award XP for submitting a song to the review queue
        if (!isPaid && ctx.user) awardXP(ctx.user.id, "review_submission").catch(() => {});
        return { success: true, isPaid, submissionId };
      }),
    setPlaying: adminProcedure
      .input(z.object({ submissionId: z.number().int().positive().nullable() }))
      .mutation(async ({ input }) => {
        await executeReviewTransport(input.submissionId === null
          ? { action: "stop" } : { action: "start", submissionId: input.submissionId });
        return { success: true };
      }),

    // One canonical queue handoff for manual skips, 90-second cutoffs, and
    // natural file endings. The guard prevents an old ended event from moving
    // the queue again after the next track is already live.
    completeAndAdvance: adminProcedure
      .input(z.object({ submissionId: z.number().int().positive(), skippedByVote: z.boolean().optional(), completionReason: z.enum(["completed", "skipped", "removed"]).optional() }))
      .mutation(async ({ input }) => {
        const result = await executeReviewTransport({ action: "complete", submissionId: input.submissionId, skippedByVote: input.skippedByVote, completionReason: input.completionReason });
        return { success: !result.stale, ...result };
      }),

    updateStatus: adminProcedure
      .input(z.object({
        id: z.number(),
        status: z.enum(["pending", "playing", "reviewed", "removed"]),
      }))
      .mutation(async ({ input }) => {
        const snapshot = await getReviewQueueSnapshot();
        if (input.status === "playing") {
          await executeReviewTransport({ action: "start", submissionId: input.id });
        } else if (snapshot.currentPlaying?.id === input.id) {
          if (input.status === "pending") await executeReviewTransport({ action: "stop" });
          else {
            await executeReviewTransport({ action: "complete", submissionId: input.id, completionReason: input.status === "removed" ? "removed" : "completed" });
            if (input.status === "removed") await updateSubmissionStatus(input.id, "removed");
          }
        } else if (input.status === "reviewed") await completeReviewSubmission(input.id);
        else await mutateReviewQueue(() => updateSubmissionStatus(input.id, input.status));
        return { success: true };
      }),

    confirmSkip: adminProcedure
      .input(z.object({ id: z.number(), skipType: z.enum(["skip", "bundle3"]).optional() }))
      .mutation(async ({ input }) => {
        await mutateReviewQueue(() => confirmSkipPayment(input.id, input.skipType ?? "skip"));
        return { success: true };
      }),

    approvePayment: adminProcedure
      .input(z.object({ id: z.number().int().positive(), kind: z.enum(["skip", "paid_submission", "full_song", "full_song_skip"]) }))
      .mutation(async ({ input }) => {
        await mutateReviewQueue(async () => {
          if (input.kind === "full_song" || input.kind === "full_song_skip") {
            const db = await getDb();
            if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
            const [song] = await db.select().from(reviewSubmissions).where(eq(reviewSubmissions.id, input.id)).limit(1);
            if (song?.isPaidSubmission && !song.paidSubmissionConfirmed) throw new TRPCError({ code: "BAD_REQUEST", message: "Approve the paid entry before approving a full-song add-on." });
          }
          await approveReviewPayment(input.id, input.kind);
        });
        return { success: true as const };
      }),

    requestSkip: protectedProcedure
      .input(z.object({ submissionId: z.number().int().positive(), receiptUrl: z.string().max(512).optional(), paymentMethod: z.string().max(64).optional() }))
      .mutation(async ({ ctx, input }) => {
        const db = await getDb();
        if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
        const [submission] = await db.select().from(reviewSubmissions).where(and(eq(reviewSubmissions.id, input.submissionId), eq(reviewSubmissions.userId, ctx.user.id))).limit(1);
        if (!submission || submission.status === "removed" || submission.status === "reviewed") throw new TRPCError({ code: "BAD_REQUEST", message: "That track is no longer eligible for a skip." });
        if (submission.skippedLine) throw new TRPCError({ code: "BAD_REQUEST", message: "That track already has a skip request." });
        if ((input.receiptUrl || input.paymentMethod) && !hasManualPaymentProof(input.receiptUrl, input.paymentMethod)) throw new TRPCError({ code: "BAD_REQUEST", message: "Provide valid Cash App or PayPal payment proof." });
        await mutateReviewQueue(() => db.update(reviewSubmissions).set({ skippedLine: true, skipPaymentConfirmed: false, paidSubmissionType: "skip", ...(input.receiptUrl ? { cashappPaymentReceiptUrl: input.receiptUrl.trim(), paymentMethod: input.paymentMethod } : {}) }).where(eq(reviewSubmissions.id, input.submissionId)));
        return { success: true as const };
      }),

    // Confirm a paid submission (3rd+ song) — admin verifies payment received
    confirmPaidSub: adminProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ input }) => {
        await mutateReviewQueue(() => confirmPaidSubmission(input.id));
        return { success: true };
      }),

    // Re-queue a previously reviewed submission back to the end of the pending queue
    requeue: adminProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ input }) => {
        await mutateReviewQueue(() => requeueSubmission(input.id));
        return { success: true };
      }),

    // Reorder queue — admin drag-and-drop
    reorder: adminProcedure
      .input(z.object({ orderedIds: z.array(z.number()) }))
      .mutation(async ({ input }) => {
        await mutateReviewQueue(() => reorderQueueSubmissions(input.orderedIds));
        return { success: true };
      }),

    setLive: adminProcedure
      .input(z.object({ isLive: z.boolean(), message: z.string().optional(), streamUrl: z.string().max(512).optional() }))
      .mutation(async ({ input }) => {
        try {
          if (input.isLive) {
            // Starting a live session — create a new active session
            await getOrCreateActiveMusicReviewSession();
          } else {
            // Ending a live session
            try {
              await endActiveMusicReviewSession();
            } catch (err) {
              console.error("[queue.setLive] Error ending session:", err);
              // Don't fail the entire mutation if session end fails
            }
            await executeReviewTransport({ action: "stop" });
          }
          await setLiveStatus(input.isLive, input.message, input.streamUrl);
          // Notify all users when going live
          if (input.isLive) {
            try {
              const db = await getDb();
              if (db) {
                const { notifications, users: usersTable } = await import('../drizzle/schema');
                const allUsers = await db.select({ id: usersTable.id }).from(usersTable);
                const message = input.message || 'Music Review is now LIVE! Submit your tracks.';
                if (allUsers.length > 0) {
                  await db.insert(notifications).values(
                    allUsers.map(u => ({
                      userId: u.id,
                      type: 'live_music_review' as const,
                      title: '\uD83D\uDD34 Music Review is LIVE',
                      body: message,
                      link: '/review',
                    }))
                  );
                }
              }
            } catch (e) { console.error('[setLive] notification error', e); }
          }
          return { success: true };
        } catch (err) {
          console.error("[queue.setLive] Error:", err);
          throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Failed to update live status" });
        }
      }),

    // Upload audio file directly for a queue submission
    uploadTrack: publicProcedure
      .input(z.object({
        artistName: z.string().min(1).max(128),
        songTitle: z.string().min(1).max(128),
        fileKey: z.string().min(1).max(512),
        fileUrl: z.string().min(1).max(512),
        contactInfo: z.string().max(256).optional(),
        wantsSkip: z.boolean().default(false),
        paidSubmissionType: z.enum(["reentry5", "reentry10", "skip"]).optional(),
        receiptUrl: z.string().max(512).optional(),
        paymentMethod: z.string().max(64).optional(),
      }))
      .output(z.union([
        z.object({ success: z.literal(true), isPaid: z.boolean().optional(), submissionId: z.number().int().positive() }),
        z.object({
          success: z.literal(false),
          limitReached: z.literal(true),
          message: z.string(),
          upgradeOptions: z.array(z.object({ type: z.string(), price: z.number(), label: z.string() })),
        }),
      ]))
      .mutation(async ({ ctx, input }) => {
        validateReviewAudioReference(input.fileKey, input.fileUrl);
        const identity = getReviewIdentity(ctx);
        await assertReviewSubmissionAllowance(identity);
        const queueState = await getQueueState();
        if (queueState?.playbackMode === "paid_only" && !input.paidSubmissionType) {
          throw new TRPCError({ code: "FORBIDDEN", message: "Music Review submissions are currently PAID ONLY. Complete the verified checkout before submitting." });
        }
        if (!ctx.user && !input.artistName?.trim()) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Enter an artist name for your guest submission." });
        }
        const isPaid = !!input.paidSubmissionType;
        if ((isPaid || input.receiptUrl || input.paymentMethod) && !hasManualPaymentProof(input.receiptUrl, input.paymentMethod)) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Provide Cash App or PayPal payment proof (receipt link or uploaded screenshot) for admin approval." });
        }
        const session = await getOrCreateActiveMusicReviewSession();
        const submissionId = await createLimitedReviewSubmission({
          userId: ctx.user?.id ?? null,
          musicReviewSessionId: session.id,
          artistName: input.artistName,
          songTitle: input.songTitle,
          submissionType: "file",
          fileKey: input.fileKey,
          fileUrl: input.fileUrl,
          contactInfo: input.contactInfo ?? null,
          skippedLine: input.wantsSkip || input.paidSubmissionType === "skip",
          skipPaymentConfirmed: false,
          isPaidSubmission: isPaid,
          paidSubmissionType: isPaid ? (input.paidSubmissionType ?? null) : null,
          paidSubmissionConfirmed: false,
          cashappPaymentReceiptUrl: input.receiptUrl?.trim() ?? null,
          paymentMethod: input.paymentMethod ?? null,
          status: "pending",
          position: 0,
        }, identity);
        if (!isPaid && ctx.user) awardXP(ctx.user.id, "review_submission").catch(() => {});
        return { success: true, isPaid, submissionId };
      }),

    // Upload audio file bytes (base64) for a queue submission
    uploadAudio: publicProcedure
      .input(z.object({
        artistName: z.string().trim().max(128).optional(),
        songTitle: z.string().min(1).max(128),
        fileName: z.string().min(1).max(256),
        fileBase64: z.string().min(1).max(27962028),
        mimeType: reviewAudioMimeSchema.default("audio/mpeg"),
        contactInfo: z.string().max(256).optional(),
        wantsSkip: z.boolean().default(false),
        paidSubmissionType: z.enum(["reentry5", "reentry10", "skip"]).optional(),
        receiptUrl: z.string().max(512).optional(),
        paymentMethod: z.string().max(64).optional(),
      }))
      .output(z.union([
        z.object({ success: z.literal(true), isPaid: z.boolean().optional(), submissionId: z.number().int().positive() }),
        z.object({
          success: z.literal(false),
          limitReached: z.literal(true),
          message: z.string(),
          upgradeOptions: z.array(z.object({ type: z.string(), price: z.number(), label: z.string() })),
        }),
      ]))
      .mutation(async ({ ctx, input }) => {
        const { bytes: buffer, ext } = validateReviewAudioUpload(input);
        const identity = getReviewIdentity(ctx);
        await assertReviewSubmissionAllowance(identity);
        const queueState = await getQueueState();
        if (queueState?.playbackMode === "paid_only" && !input.paidSubmissionType) {
          throw new TRPCError({ code: "FORBIDDEN", message: "Music Review submissions are currently PAID ONLY. Complete the verified checkout before submitting." });
        }
        if (!ctx.user && !input.artistName?.trim()) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Enter an artist name for your guest submission." });
        }
        const isPaid = !!input.paidSubmissionType;
        if ((isPaid || input.receiptUrl || input.paymentMethod) && !hasManualPaymentProof(input.receiptUrl, input.paymentMethod)) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Provide Cash App or PayPal payment proof (receipt link or uploaded screenshot) for admin approval." });
        }
        // Get the active session to link this submission to it
        const session = await getOrCreateActiveMusicReviewSession();
        // Auto-resolve artist name from the user's registered profile
        const profile = ctx.user ? await getArtistProfile(ctx.user.id) : null;
        const artistName = input.artistName?.trim() || profile?.artistName || ctx.user?.artistName || ctx.user?.name || "Guest Artist";
        const key = `queue-submissions/${Date.now()}-${artistName.replace(/[^a-z0-9]/gi, "_")}.${ext}`;
        const { key: storedKey, url } = await storagePut(key, buffer, input.mimeType);
        const submissionId = await createLimitedReviewSubmission({
          userId: ctx.user?.id ?? null,
          musicReviewSessionId: session.id,
          artistName,
          songTitle: input.songTitle,
          submissionType: "file",
          fileKey: storedKey,
          fileUrl: url,
          contactInfo: input.contactInfo ?? null,
          skippedLine: input.wantsSkip || input.paidSubmissionType === "skip",
          skipPaymentConfirmed: false,
          isPaidSubmission: isPaid,
          paidSubmissionType: isPaid ? (input.paidSubmissionType ?? null) : null,
          paidSubmissionConfirmed: false,
          cashappPaymentReceiptUrl: input.receiptUrl?.trim() ?? null,
          paymentMethod: input.paymentMethod ?? null,
          status: "pending",
          position: 0,
        }, identity);
        // Auto-save to artist's music catalogue so it appears on their profile
        try {
          if (!ctx.user) return { success: true, isPaid, submissionId };
          await addUserSong({
            userId: ctx.user.id,
            title: input.songTitle,
            artistName,
            fileKey: storedKey,
            fileUrl: url,
            isPublic: true,
          });
        } catch (e) {
          // Non-fatal — submission still goes through even if catalogue insert fails
          console.warn("[queue.uploadAudio] Failed to auto-save to catalogue:", e);
        }
        if (!isPaid && ctx.user) awardXP(ctx.user.id, "review_submission").catch(() => {});
        return { success: true, isPaid, submissionId };
      }),

    // Get past reviewed submissions (history)
    getReviewed: publicProcedure.query(async ({ ctx }) => {
      const songs = await getReviewedSubmissions(50);
      return ctx.user?.role === "admin" ? songs : songs.map(song => sanitizePublicReviewSubmission(song));
    }),

    // 🔥 / 🗑️ reaction on a submission (one per user per submission)
    react: protectedProcedure
      .input(z.object({
        submissionId: z.number(),
        reaction: z.enum(["fire", "trash"]),
        occurrenceId: z.string().max(64).optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        const vote = await castSongReaction(input.submissionId, ctx.user.id, input.reaction, input.occurrenceId);
        if (!vote.changed) return { success: true, changed: false };
        // Award fan XP to voter
        awardXP(ctx.user.id, "vote_cast", { amount: 2 }).catch(() => {});
        // Award artist XP to submission owner when they receive a fire vote
        if (input.reaction === "fire") {
          const { getDb } = await import("./db");
          const { reviewSubmissions: rs } = await import("../drizzle/schema");
          const { eq } = await import("drizzle-orm");
          const db = await getDb();
          if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
          if (db) {
            const [sub] = await db.select({ userId: rs.userId }).from(rs).where(eq(rs.id, input.submissionId)).limit(1);
            if (sub?.userId && sub.userId !== ctx.user.id) {
              awardXP(sub.userId, "fire_vote_received").catch(() => {});
            }
          }
        }
        try {
          const { getDb } = await import("./db");
          const { reviewSubmissions: rs, notifications: notifTable } = await import("../drizzle/schema");
          const { eq } = await import("drizzle-orm");
          const db = await getDb();
          if (db) {
            const [submission] = await db.select({ userId: rs.userId, songTitle: rs.songTitle, artistName: rs.artistName }).from(rs).where(eq(rs.id, input.submissionId)).limit(1);
            if (submission?.userId && submission.userId !== ctx.user.id) {
              await db.insert(notifTable).values({
                userId: submission.userId,
                type: "fire_vote_change",
                title: input.reaction === "fire" ? "Your song got a Fire vote" : "Your song got a Trash vote",
                body: `${ctx.user.artistName || ctx.user.name || "A listener"} marked ${submission.songTitle} ${input.reaction === "fire" ? "🔥 Fire" : "🗑️ Trash"}.`,
                metadata: JSON.stringify({ submissionId: input.submissionId, reaction: input.reaction, voterUserId: ctx.user.id, artistName: submission.artistName }),
                link: "/review",
              });
            }
          }
        } catch {}
        return { success: true };
      }),
    // Vote To Skip — five free votes per active review session, one vote per user per track.
    getSkipVoteStatus: protectedProcedure
      .input(z.object({ submissionId: z.number().int().positive() }))
      .query(async ({ ctx, input }) => {
        const db = await getDb();
        if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
        const [session] = await db.select().from(musicReviewSessions).where(eq(musicReviewSessions.isActive, true)).limit(1);
        const [membership] = await db.select().from(reviewPlusMemberships).where(and(eq(reviewPlusMemberships.userId, ctx.user.id), eq(reviewPlusMemberships.status, "active"))).orderBy(desc(reviewPlusMemberships.createdAt)).limit(1);
        const reviewPlusActive = !!membership && (!membership.currentPeriodEnd || membership.currentPeriodEnd.getTime() > Date.now());
        const unlimited = hasUnlimitedReviewSkipAccess(ctx.user.role, reviewPlusActive);
        const { start, end } = getUtcCalendarDayWindow();
        const dailyVotes = unlimited ? [] : await db.select({ id: reviewSkipVotes.id }).from(reviewSkipVotes).where(and(
          eq(reviewSkipVotes.userId, ctx.user.id),
          gte(reviewSkipVotes.createdAt, start),
          lt(reviewSkipVotes.createdAt, end),
        ));
        const limit = unlimited ? null : STANDARD_DAILY_SKIP_VOTE_LIMIT;
        if (!session) return { votes: 0, limit, dailyVotesUsed: dailyVotes.length, dailyVotesRemaining: getDailySkipVotesRemaining(dailyVotes.length, unlimited), hasVoted: false, sessionId: null as number | null, reviewPlusActive, unlimited, resetsAt: end };
        const votes = await db.select().from(reviewSkipVotes).where(and(
          eq(reviewSkipVotes.musicReviewSessionId, session.id),
          eq(reviewSkipVotes.submissionId, input.submissionId),
        ));
        const mine = votes.some((vote) => vote.userId === ctx.user.id);
        return { votes: votes.length, limit, dailyVotesUsed: dailyVotes.length, dailyVotesRemaining: getDailySkipVotesRemaining(dailyVotes.length, unlimited), hasVoted: mine, sessionId: session.id, reviewPlusActive, unlimited, resetsAt: end };
      }),

    voteToSkip: protectedProcedure
      .input(z.object({ submissionId: z.number().int().positive() }))
      .mutation(async ({ ctx, input }) => {
        const db = await getDb();
        if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
        const [session] = await db.select().from(musicReviewSessions).where(eq(musicReviewSessions.isActive, true)).limit(1);
        if (!session) throw new TRPCError({ code: "BAD_REQUEST", message: "There is no active Music Review session." });
        const [membership] = await db.select().from(reviewPlusMemberships).where(and(eq(reviewPlusMemberships.userId, ctx.user.id), eq(reviewPlusMemberships.status, "active"))).orderBy(desc(reviewPlusMemberships.createdAt)).limit(1);
        const reviewPlusActive = !!membership && (!membership.currentPeriodEnd || membership.currentPeriodEnd.getTime() > Date.now());
        const unlimited = hasUnlimitedReviewSkipAccess(ctx.user.role, reviewPlusActive);
        const voteLimit = unlimited ? null : STANDARD_DAILY_SKIP_VOTE_LIMIT;
        const { start, end } = getUtcCalendarDayWindow();
        const dailyVotes = unlimited ? [] : await db.select({ id: reviewSkipVotes.id }).from(reviewSkipVotes).where(and(
          eq(reviewSkipVotes.userId, ctx.user.id),
          gte(reviewSkipVotes.createdAt, start),
          lt(reviewSkipVotes.createdAt, end),
        ));
        if (!unlimited && dailyVotes.length >= STANDARD_DAILY_SKIP_VOTE_LIMIT) {
          throw new TRPCError({ code: "FORBIDDEN", message: "You have used all five free Vote To Skip actions for today. Join Review+ for unlimited skip voting." });
        }
        const existing = await db.select({ id: reviewSkipVotes.id }).from(reviewSkipVotes).where(and(
          eq(reviewSkipVotes.musicReviewSessionId, session.id),
          eq(reviewSkipVotes.submissionId, input.submissionId),
          eq(reviewSkipVotes.userId, ctx.user.id),
        )).limit(1);
        if (existing[0]) throw new TRPCError({ code: "BAD_REQUEST", message: "You already voted to skip this track." });
        const [submission] = await db.select({ id: reviewSubmissionsTable.id, status: reviewSubmissionsTable.status })
          .from(reviewSubmissionsTable).where(eq(reviewSubmissionsTable.id, input.submissionId)).limit(1);
        if (!submission || (submission.status !== "playing" && submission.status !== "pending")) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "That track is no longer eligible for Vote To Skip." });
        }
        await db.insert(reviewSkipVotes).values({ musicReviewSessionId: session.id, submissionId: input.submissionId, userId: ctx.user.id });
        const votes = await db.select({ id: reviewSkipVotes.id }).from(reviewSkipVotes).where(and(
          eq(reviewSkipVotes.musicReviewSessionId, session.id),
          eq(reviewSkipVotes.submissionId, input.submissionId),
        ));
        const [queueSettings] = await db.select().from(queueState).limit(1);
        // Votes deliberately do not mutate the current-playing cursor. Only a
        // producer transport action can move a live review, which prevents a
        // vote race from advancing the database without updating shared audio.
        const thresholdReached = Boolean(queueSettings?.autoSkipThreshold && votes.length >= queueSettings.autoSkipThreshold && queueSettings.currentPlayingId === input.submissionId);
        return { success: true as const, votes: votes.length, limit: voteLimit, dailyVotesUsed: unlimited ? 0 : dailyVotes.length + 1, dailyVotesRemaining: getDailySkipVotesRemaining(dailyVotes.length + 1, unlimited), sessionId: session.id, reviewPlusActive, unlimited, resetsAt: end, autoAdvanced: false, thresholdReached };
      }),

    // Get fire/trash counts for a submissionn
    getReactions: publicProcedure
      .input(z.object({ submissionId: z.number() }))
      .query(async ({ input }) => {
        return getSongReactionCounts(input.submissionId);
      }),

    // Get the current user's reaction for a submission
    getMyReaction: protectedProcedure
      .input(z.object({ submissionId: z.number() }))
      .query(async ({ ctx, input }) => {
        return getUserSongReaction(input.submissionId, ctx.user.id);
      }),
    // Set playback mode and pricing — admin only
    setPlaybackMode: adminProcedure
      .input(z.object({
        playbackMode: z.enum(["90sec", "full", "paid_only"]),
        submitPriceCents: z.number().min(0).max(100000).optional(),
        skipPriceCents: z.number().min(0).max(100000).optional(),
        fullSongPriceCents: z.number().min(0).max(100000).optional(),
        autoSkipThreshold: z.number().int().min(0).max(100000).optional(),
      }))
      .mutation(async ({ input }) => {
        const db = await getDb();
        if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
        const { queueState: qs } = await import("../drizzle/schema");
        const existing = await db.select().from(qs).limit(1);
        const updateData: Record<string, unknown> = { playbackMode: input.playbackMode };
        if (input.submitPriceCents !== undefined) updateData.submitPriceCents = input.submitPriceCents;
        if (input.skipPriceCents !== undefined) updateData.skipPriceCents = input.skipPriceCents;
        if (input.fullSongPriceCents !== undefined) updateData.fullSongPriceCents = input.fullSongPriceCents;
        if (input.autoSkipThreshold !== undefined) updateData.autoSkipThreshold = input.autoSkipThreshold;
        if (existing.length === 0) {
          await db.insert(qs).values({ isLive: false, ...updateData } as any);
        } else {
          await db.update(qs).set(updateData);
        }
        return { success: true };
      }),
  }),

  // -- Music Review Judge Broadcasts --------------------------------
  review: router({
    createJudgeInvite: adminProcedure
      .input(z.object({ invitedEmail: z.string().email().optional(), expiresInHours: z.number().int().min(1).max(168).default(72) }))
      .mutation(async ({ ctx, input }) => {
        const db = await getDb();
        if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
        const token = randomBytes(32).toString("hex");
        const expiresAt = new Date(Date.now() + input.expiresInHours * 60 * 60 * 1000);
        await db.insert(reviewJudgeInvites).values({ token, createdByUserId: ctx.user.id, invitedEmail: input.invitedEmail ?? null, expiresAt });
        return { token, expiresAt, inviteUrl: `/review?judge_invite=${token}` };
      }),

    getJudgeInvites: adminProcedure.query(async () => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      return db.select().from(reviewJudgeInvites).orderBy(desc(reviewJudgeInvites.createdAt)).limit(100);
    }),

    revokeJudgeInvite: adminProcedure
      .input(z.object({ inviteId: z.number().int().positive() }))
      .mutation(async ({ input }) => {
        const db = await getDb();
        if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
        await db.update(reviewJudgeInvites).set({ status: "revoked" }).where(eq(reviewJudgeInvites.id, input.inviteId));
        return { success: true as const };
      }),

    acceptJudgeInvite: protectedProcedure
      .input(z.object({ token: z.string().min(32).max(128) }))
      .mutation(async ({ ctx, input }) => {
        const db = await getDb();
        if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
        const [invite] = await db.select().from(reviewJudgeInvites).where(eq(reviewJudgeInvites.token, input.token)).limit(1);
        if (!invite || invite.status !== "pending" || invite.expiresAt.getTime() <= Date.now()) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "This judge invitation is invalid or expired." });
        }
        if (invite.invitedEmail && invite.invitedEmail.toLowerCase() !== (ctx.user.email ?? "").toLowerCase()) {
          throw new TRPCError({ code: "FORBIDDEN", message: "This invitation was issued for a different email address." });
        }
        await db.update(users).set({ role: "judge" }).where(eq(users.id, ctx.user.id));
        await db.update(reviewJudgeInvites).set({ status: "accepted", acceptedByUserId: ctx.user.id }).where(eq(reviewJudgeInvites.id, invite.id));
        return { success: true as const, role: "judge" as const };
      }),

    // A verified judge requests a panel seat first. Camera and microphone are
    // never opened until an admin approves this request from the review page.
    requestPanelSeat: protectedProcedure.mutation(async ({ ctx }) => {
      if (ctx.user.role !== "judge") {
        throw new TRPCError({ code: "FORBIDDEN", message: "Verified judge access is required to request a panel seat." });
      }
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const [queue] = await db.select({ isLive: queueState.isLive }).from(queueState).limit(1);
      if (!queue?.isLive) throw new TRPCError({ code: "BAD_REQUEST", message: "The review is not live yet." });

      const [existing] = await db.select().from(judgeStreams).where(and(
        eq(judgeStreams.userId, ctx.user.id),
        inArray(judgeStreams.status, ["pending", "approved", "active"]),
      )).orderBy(desc(judgeStreams.createdAt)).limit(1);
      if (existing) return { success: true as const, request: existing, reused: true };

      const request = await createJudgeBroadcast({
        userId: ctx.user.id,
        musicReviewSessionId: null,
        roomName: `review-judge-${ctx.user.id}-${Date.now()}`,
        ingressId: null as any,
        rtmpUrl: null as any,
        rtmpKey: null as any,
        status: "pending",
      });
      return { success: true as const, request, reused: false };
    }),

    getMyPanelSeat: protectedProcedure.query(async ({ ctx }) => {
      const db = await getDb();
      if (!db) return null;
      const [request] = await db.select().from(judgeStreams).where(and(
        eq(judgeStreams.userId, ctx.user.id),
        inArray(judgeStreams.status, ["pending", "approved", "active"]),
      )).orderBy(desc(judgeStreams.createdAt)).limit(1);
      return request ?? null;
    }),

    getPanelSeatRequests: adminProcedure.query(async () => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      return db.select({
        id: judgeStreams.id,
        userId: judgeStreams.userId,
        roomName: judgeStreams.roomName,
        status: judgeStreams.status,
        createdAt: judgeStreams.createdAt,
        judgeName: sql<string>`COALESCE(NULLIF(${users.artistName}, ''), ${users.name}, CONCAT('Judge ', ${judgeStreams.userId}))`,
      }).from(judgeStreams)
        .leftJoin(users, eq(judgeStreams.userId, users.id))
        .where(inArray(judgeStreams.status, ["pending", "approved", "active"]))
        .orderBy(asc(judgeStreams.createdAt));
    }),

    decidePanelSeat: adminProcedure
      .input(z.object({ broadcastId: z.number().int().positive(), approve: z.boolean() }))
      .mutation(async ({ input }) => {
        const db = await getDb();
        if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
        const [request] = await db.select().from(judgeStreams).where(eq(judgeStreams.id, input.broadcastId)).limit(1);
        if (!request || request.status !== "pending") throw new TRPCError({ code: "BAD_REQUEST", message: "This seat request is no longer pending." });
        if (!input.approve) {
          await db.update(judgeStreams).set({ status: "ended", endedAt: new Date() }).where(eq(judgeStreams.id, input.broadcastId));
          return { success: true as const, status: "ended" as const };
        }
        const occupied = await db.select({ id: judgeStreams.id }).from(judgeStreams).where(inArray(judgeStreams.status, ["approved", "active"]));
        if (occupied.length >= 6) throw new TRPCError({ code: "BAD_REQUEST", message: "The six-seat Mitten Panel is full." });
        await db.update(judgeStreams).set({ status: "approved" }).where(eq(judgeStreams.id, input.broadcastId));
        return { success: true as const, status: "approved" as const };
      }),

    // Start a judge/admin broadcast during music review (browser WebRTC — no RTMP ingress)
    startBroadcast: protectedProcedure
      .mutation(async ({ ctx }) => {
        // Only judges and admins can broadcast
        if (ctx.user.role !== "judge" && ctx.user.role !== "admin") {
          throw new TRPCError({ code: "FORBIDDEN", message: "Only judges and admins can broadcast" });
        }
        const db = await getDb();
        if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
        const [existing] = await db.select().from(judgeStreams).where(and(
          eq(judgeStreams.userId, ctx.user.id),
          inArray(judgeStreams.status, ["pending", "approved", "active"]),
        )).orderBy(desc(judgeStreams.createdAt)).limit(1);
        if (!existing) throw new TRPCError({ code: "BAD_REQUEST", message: "Request a Mitten Panel seat before joining." });
        if (existing.status === "pending") throw new TRPCError({ code: "BAD_REQUEST", message: "Your panel request is waiting for admin approval." });

        // Reuse an approved/active seat and issue a fresh publisher token.
        if (existing.status === "approved" || existing.status === "active") {
          const identity = `judge-browser-${ctx.user.id}`;
          const displayName = ctx.user.artistName || ctx.user.name || `Judge ${ctx.user.id}`;
          const token = await generateStreamerToken(existing.roomName, identity, displayName);
          return { success: true, broadcast: { id: existing.id, userId: existing.userId, roomName: existing.roomName, status: existing.status }, token, livekitUrl: ENV.livekitUrl };
        }
        throw new TRPCError({ code: "BAD_REQUEST", message: "This panel seat is not available." });
      }),

    // A browser broadcast becomes public only after its camera and microphone tracks publish successfully.
    activateBroadcast: protectedProcedure
      .input(z.object({ broadcastId: z.number() }))
      .mutation(async ({ ctx, input }) => {
        if (ctx.user.role !== "judge" && ctx.user.role !== "admin") {
          throw new TRPCError({ code: "FORBIDDEN", message: "Only judges and admins can activate a broadcast" });
        }
        const db = await getDb();
        if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
        const [broadcast] = await db.select().from(judgeStreams).where(eq(judgeStreams.id, input.broadcastId)).limit(1);
        if (!broadcast || broadcast.userId !== ctx.user.id) {
          throw new TRPCError({ code: "FORBIDDEN", message: "Not your broadcast" });
        }
        if (broadcast.status !== "approved" && broadcast.status !== "active") {
          throw new TRPCError({ code: "BAD_REQUEST", message: "This broadcast is no longer available" });
        }
        await db.update(judgeStreams).set({ status: "active" }).where(eq(judgeStreams.id, input.broadcastId));
        return { success: true as const };
      }),

    // Judges can cast an unlimited, identified Vote To Skip from the Judge Panel.
    judgeVoteToSkip: protectedProcedure
      .input(z.object({ submissionId: z.number().int().positive() }))
      .mutation(async ({ ctx, input }) => {
        if (ctx.user.role !== "judge" && ctx.user.role !== "admin") {
          throw new TRPCError({ code: "FORBIDDEN", message: "Only active judges can use the Judge Panel skip vote." });
        }
        const db = await getDb();
        if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
        const [session] = await db.select().from(musicReviewSessions).where(eq(musicReviewSessions.isActive, true)).limit(1);
        if (!session) throw new TRPCError({ code: "BAD_REQUEST", message: "There is no active Music Review session." });
        const [existingVote] = await db.select({ id: reviewSkipVotes.id }).from(reviewSkipVotes).where(and(
          eq(reviewSkipVotes.musicReviewSessionId, session.id),
          eq(reviewSkipVotes.submissionId, input.submissionId),
          eq(reviewSkipVotes.userId, ctx.user.id),
        )).limit(1);
        if (existingVote) throw new TRPCError({ code: "BAD_REQUEST", message: "You have already voted to skip this track." });
        const [submission] = await db.select({ id: reviewSubmissionsTable.id, status: reviewSubmissionsTable.status })
          .from(reviewSubmissionsTable).where(eq(reviewSubmissionsTable.id, input.submissionId)).limit(1);
        if (!submission || (submission.status !== "playing" && submission.status !== "pending")) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "That track is no longer eligible for Vote To Skip." });
        }
        await db.insert(reviewSkipVotes).values({ musicReviewSessionId: session.id, submissionId: input.submissionId, userId: ctx.user.id });
        const votes = await db.select({ id: reviewSkipVotes.id }).from(reviewSkipVotes).where(and(
          eq(reviewSkipVotes.musicReviewSessionId, session.id),
          eq(reviewSkipVotes.submissionId, input.submissionId),
        ));
        const [queueSettings] = await db.select().from(queueState).limit(1);
        const thresholdReached = Boolean(queueSettings?.autoSkipThreshold && votes.length >= queueSettings.autoSkipThreshold && queueSettings.currentPlayingId === input.submissionId);
        return { success: true as const, votes: votes.length, autoAdvanced: false, thresholdReached };
      }),

    // End a judge broadcast
    endBroadcast: protectedProcedure
      .input(z.object({ broadcastId: z.number() }))
      .mutation(async ({ ctx, input }) => {
        const db = await getDb();
        if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
        
        // Verify ownership
        const broadcast = await db.select().from(judgeStreams).where(eq(judgeStreams.id, input.broadcastId)).limit(1);
        if (!broadcast[0] || broadcast[0].userId !== ctx.user.id) {
          throw new TRPCError({ code: "FORBIDDEN", message: "Not your broadcast" });
        }
        
        // Delete ingress if one exists (browser-only broadcasts have no ingress)
        if (broadcast[0].ingressId) {
          await deleteIngress(broadcast[0].ingressId);
        }
        
        // End broadcast
        await endJudgeBroadcast(input.broadcastId);
        
        console.log(`[Judge Broadcast] ${ctx.user.name} ended broadcast`);
        
        return { success: true };
      }),

    // Get active judge broadcasts
    getActive: publicProcedure.query(async () => {
      return getActiveJudgeBroadcasts();
    }),

    // Admin: force-end any judge broadcast
    forceEnd: adminProcedure
      .input(z.object({ broadcastId: z.number() }))
      .mutation(async ({ input }) => {
        const db = await getDb();
        if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
        const [broadcast] = await db.select().from(judgeStreams).where(eq(judgeStreams.id, input.broadcastId)).limit(1);
        if (!broadcast) throw new TRPCError({ code: 'NOT_FOUND', message: 'Broadcast not found' });
        
        // Delete LiveKit ingress if it exists
        if (broadcast.ingressId) {
          try {
            await deleteIngress(broadcast.ingressId);
          } catch (e) {
            console.warn(`[Judge Broadcast] Failed to delete ingress ${broadcast.ingressId}:`, e);
          }
        }
        
        // Mark as ended in database
        await db.update(judgeStreams).set({ status: 'ended' }).where(eq(judgeStreams.id, input.broadcastId));
        return { success: true };
      }),

    // Get a specific judge's broadcast credentials (for OBS setup)
    getMyBroadcast: protectedProcedure.query(async ({ ctx }) => {
      return getJudgeBroadcast(ctx.user.id);
    }),

    // Generate a LiveKit publish token for native browser broadcasting (no RTMP ingress needed)
    getJudgeToken: protectedProcedure
      .input(z.object({ broadcastId: z.number() }))
      .mutation(async ({ ctx, input }) => {
        if (ctx.user.role !== 'judge' && ctx.user.role !== 'admin') {
          throw new TRPCError({ code: 'FORBIDDEN', message: 'Only judges and admins can broadcast' });
        }
        const db = await getDb();
        if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
        const [broadcast] = await db.select().from(judgeStreams).where(eq(judgeStreams.id, input.broadcastId)).limit(1);
        if (!broadcast || broadcast.userId !== ctx.user.id) {
          throw new TRPCError({ code: 'FORBIDDEN', message: 'Not your broadcast' });
        }
        const identity = `judge-browser-${ctx.user.id}`;
        const displayName = ctx.user.artistName || ctx.user.name || `Judge ${ctx.user.id}`;
        const token = await generateStreamerToken(broadcast.roomName, identity, displayName);
        return { token, roomName: broadcast.roomName, livekitUrl: ENV.livekitUrl };
      }),

    // Generate a viewer token to watch a judge's native broadcast
    getJudgeViewerToken: publicProcedure
      .input(z.object({ broadcastId: z.number() }))
      .query(async ({ ctx, input }) => {
        const db = await getDb();
        if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
        const [broadcast] = await db.select().from(judgeStreams).where(eq(judgeStreams.id, input.broadcastId)).limit(1);
        if (!broadcast || broadcast.status !== 'active') {
          throw new TRPCError({ code: 'NOT_FOUND', message: 'Broadcast not found or ended' });
        }
        const identity = ctx.user ? `viewer-${ctx.user.id}` : `anon-${Date.now()}`;
        const displayName = ctx.user ? (ctx.user.artistName || ctx.user.name || `User${ctx.user.id}`) : 'Viewer';
        const token = await generateViewerToken(broadcast.roomName, identity, displayName);
        return { token, roomName: broadcast.roomName, livekitUrl: ENV.livekitUrl };
      }),
  }),

  // -- Artist of the Weekk ---------------------------------------
  artistOfWeek: router({
    getCurrent: publicProcedure.query(async () => {
      return getActiveArtistOfWeek();
    }),

    getAll: publicProcedure.query(async () => {
      return getAllArtistsOfWeek();
    }),

    set: adminProcedure
      .input(z.object({
        artistName: z.string().min(1).max(128),
        bio: z.string().optional(),
        imageUrl: z.string().optional(),
        instagramUrl: z.string().optional(),
        youtubeUrl: z.string().optional(),
        spotifyUrl: z.string().optional(),
        featuredVideoId: z.string().optional(),
        audioTrackUrl: z.string().max(512).optional(),
        audioTrackTitle: z.string().max(128).optional(),
      }))
      .mutation(async ({ input }) => {
        await upsertArtistOfWeek({
          artistName: input.artistName,
          bio: input.bio ?? null,
          imageUrl: input.imageUrl ?? null,
          instagramUrl: input.instagramUrl ?? null,
          youtubeUrl: input.youtubeUrl ?? null,
          spotifyUrl: input.spotifyUrl ?? null,
          featuredVideoId: input.featuredVideoId ?? null,
          audioTrackUrl: input.audioTrackUrl ?? null,
          audioTrackTitle: input.audioTrackTitle ?? null,
          isActive: true,
          weekOf: new Date(),
        });
        return { success: true };
      }),
  }),

  // -- Music Wars Wheel -----------------------------------------
  warsWheel: router({
    getEntries: publicProcedure.query(async () => {
      const [entries, settings] = await Promise.all([
        getActiveWheelEntries(),
        getAllSettings(),
      ]);
      return {
        entries,
        isPaid: settings["wheel_paid_mode"] === "true",
        isOpen: settings["wheel_open"] !== "false",
        entryFee: settings["wheel_entry_fee"] ?? "10",
        currentRound: parseInt(settings["wheel_current_round"] ?? "1"),
      };
    }),

    getAllEntries: adminProcedure.query(async () => {
      return getAllWheelEntries();
    }),

    submit: protectedProcedure
      .input(z.object({
        songTitle: z.string().min(1).max(128),
        songUrl: z.string().max(512).optional(),
        songFileKey: z.string().max(512).optional(),
        songFileUrl: z.string().max(512).optional(),
        contactInfo: z.string().max(256).optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        // Auto-resolve artist name from the user's registered profile
        const profile = await getArtistProfile(ctx.user.id);
        const artistName = profile?.artistName ?? ctx.user.artistName ?? ctx.user.name ?? "Unknown Artist";
        const isPaid = (await getSetting("wheel_paid_mode")) === "true";
        await addWheelEntry({
          userId: ctx.user.id,
          artistName,
          songTitle: input.songTitle,
          songUrl: input.songUrl ?? null,
          songFileKey: input.songFileKey ?? null,
          songFileUrl: input.songFileUrl ?? null,
          contactInfo: input.contactInfo ?? null,
          paid: isPaid,
          paymentConfirmed: !isPaid,
          status: isPaid ? "pending" : "active",
          wheelPosition: 0,
          roundNumber: 1,
        });
        try {
          await addUserSongIfMissing(buildWheelCatalogueSong({
            userId: ctx.user.id,
            title: input.songTitle,
            artistName,
            songUrl: input.songUrl,
            fileKey: input.songFileKey,
            fileUrl: input.songFileUrl,
          }));
        } catch (error) {
          console.warn("[warsWheel.submit] Catalogue auto-link skipped:", error);
        }
        return { success: true, requiresPayment: isPaid };
      }),

    updateStatus: adminProcedure
      .input(z.object({
        id: z.number(),
        status: z.enum(["pending", "active", "eliminated", "winner", "removed"]),
      }))
      .mutation(async ({ input }) => {
        await updateWheelEntryStatus(input.id, input.status);
        return { success: true };
      }),

    confirmPayment: adminProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ input }) => {
        await confirmWheelPayment(input.id);
        return { success: true };
      }),

    getUserEntries: protectedProcedure.query(async ({ ctx }) => {
      return getUserWheelEntries(ctx.user.id);
    }),

    setSettings: adminProcedure
      .input(z.object({
        isPaid: z.boolean().optional(),
        isOpen: z.boolean().optional(),
        entryFee: z.string().optional(),
        currentRound: z.number().optional(),
      }))
      .mutation(async ({ input }) => {
        if (input.isPaid !== undefined) await setSetting("wheel_paid_mode", String(input.isPaid));
        if (input.isOpen !== undefined) await setSetting("wheel_open", String(input.isOpen));
        if (input.entryFee !== undefined) await setSetting("wheel_entry_fee", input.entryFee);
        if (input.currentRound !== undefined) await setSetting("wheel_current_round", String(input.currentRound));
        return { success: true };
      }),

    // Remove a single wheel entry (admin)
    removeEntry: adminProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ input }) => {
        await updateWheelEntryStatus(input.id, "removed");
        return { success: true };
      }),

    // Mark an entry as "called" (picked by wheel) — auto-removes from future spins
    markCalled: adminProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ input }) => {
        await updateWheelEntryStatus(input.id, "eliminated");
        return { success: true };
      }),

    // Advance all winners to next war (copy winner entries as new active entries)
    advanceWinners: adminProcedure.mutation(async () => {
      const entries = await getAllWheelEntries();
      const nextWarEntries = buildNextWarEntries(entries);
      await Promise.all(nextWarEntries.map(entry => addWheelEntry(entry)));
      return { success: true, advancedCount: nextWarEntries.length };
    }),

    // Get queue position for the logged-in user
    getQueuePosition: protectedProcedure.query(async ({ ctx }) => {
      const entries = await getAllWheelEntries();
      const active = entries.filter(e => e.status === "active");
      const myIdx = active.findIndex(e => e.userId === ctx.user.id);
      if (myIdx === -1) return { inQueue: false, position: 0, ahead: 0 };
      return { inQueue: true, position: myIdx + 1, ahead: myIdx };
    }),

    // Set the two battle contestants from wheel entries (admin picks, marks them called)
    setBattleContestants: adminProcedure
      .input(z.object({
        contestant1Id: z.number(),
        contestant2Id: z.number(),
        contestant3Id: z.number().optional(),
        isTripleThreat: z.boolean().optional(),
      }))
      .mutation(async ({ input, ctx }) => {
        const entries = await getAllWheelEntries();
        const c1 = entries.find(e => e.id === input.contestant1Id);
        const c2 = entries.find(e => e.id === input.contestant2Id);
        const c3 = input.contestant3Id ? entries.find(e => e.id === input.contestant3Id) : undefined;
        if (!c1 || !c2) throw new TRPCError({ code: "NOT_FOUND", message: "Entry not found" });
        if (input.contestant3Id && !c3) throw new TRPCError({ code: "NOT_FOUND", message: "Contestant 3 not found" });
        // Mark contestants as eliminated (removed from wheel)
        await updateWheelEntryStatus(input.contestant1Id, "eliminated");
        await updateWheelEntryStatus(input.contestant2Id, "eliminated");
        if (c3) await updateWheelEntryStatus(c3.id, "eliminated");
        // Set active battle with song info
        await setActiveBattle({
          contestant1Name: c1.artistName,
          contestant1SongTitle: c1.songTitle ?? undefined,
          contestant1SongUrl: c1.songUrl ?? undefined,
          contestant2Name: c2.artistName,
          contestant2SongTitle: c2.songTitle ?? undefined,
          contestant2SongUrl: c2.songUrl ?? undefined,
          contestant3Name: c3?.artistName ?? null,
          contestant3SongTitle: c3?.songTitle ?? null,
          contestant3SongUrl: c3?.songUrl ?? null,
          isTripleThreat: input.isTripleThreat ?? !!c3,
          roundNumber: 1,
          status: "voting",
        });
        // Notify users if they have accounts
        const notifyUser = async (entry: typeof c1 | undefined, picked: boolean) => {
          if (!entry?.userId) return;
          const notification = createPickedNotification(picked);
          await setSetting(`notify_user_${entry.userId}`, JSON.stringify(notification));
          ctx.io?.to("music_wars").emit("wheel:notification", { userId: entry.userId, ...notification });
        };
        await notifyUser(c1, true);
        await notifyUser(c2, true);
        if (c3) await notifyUser(c3, true);
        return { success: true, contestant1: c1, contestant2: c2, contestant3: c3 ?? null };
      }),

    // Get notification for current user
    getMyNotification: protectedProcedure.query(async ({ ctx }) => {
      const raw = await getSetting(`notify_user_${ctx.user.id}`);
      if (!raw) return null;
      try { return JSON.parse(raw) as { type: string; message: string; timestamp: number }; }
      catch { return null; }
    }),

    // Dismiss notification
    dismissNotification: protectedProcedure.mutation(async ({ ctx }) => {
      await setSetting(`notify_user_${ctx.user.id}`, "");
      return { success: true };
    }),

    // Full war reset: delete ALL wheel entries, votes, and close active battle
    resetCurrentWar: adminProcedure.mutation(async ({ ctx }) => {
      await fullWarReset();
      await clearWheelSpinState();
      // Broadcast war reset to all connected clients so they clear votes in real-time
      ctx.io?.to("music_wars").emit("war:reset");
      return { success: true };
    }),

    // Get persistent wheel spin state (survives page refresh)
    getSpinState: publicProcedure.query(async () => {
      return getWheelSpinState();
    }),

    // Admin: save contestant 1 pick to DB (spin 1 complete)
    saveSpinState: adminProcedure
      .input(z.object({
        spinCount: z.union([z.literal(0), z.literal(1)]),
        contestant1Id: z.number().nullable(),
        contestant1Name: z.string().nullable(),
      }))
      .mutation(async ({ ctx, input }) => {
        await setWheelSpinState({
          spinCount: input.spinCount,
          contestant1Id: input.contestant1Id,
          contestant1Name: input.contestant1Name,
        });
        // Broadcast to all clients so they sync immediately
        ctx.io?.to("music_wars").emit("wheel:spin_state", {
          spinCount: input.spinCount,
          contestant1Id: input.contestant1Id,
          contestant1Name: input.contestant1Name,
        });
        return { success: true };
      }),

    // Admin: reset only the spin state (not the full war)
    resetSpinState: adminProcedure.mutation(async ({ ctx }) => {
      await clearWheelSpinState();
      ctx.io?.to("music_wars").emit("wheel:spin_state", {
        spinCount: 0, contestant1Id: null, contestant1Name: null,
      });
      return { success: true };
    }),

    // Mark an entry as "called" with spin state update (admin picks contestant 1)
    markCalledAndSaveState: adminProcedure
      .input(z.object({
        id: z.number(),
        artistName: z.string(),
      }))
      .mutation(async ({ ctx, input }) => {
        await updateWheelEntryStatus(input.id, "eliminated");
        await setWheelSpinState({
          spinCount: 1,
          contestant1Id: input.id,
          contestant1Name: input.artistName,
        });
        ctx.io?.to("music_wars").emit("wheel:spin_state", {
          spinCount: 1,
          contestant1Id: input.id,
          contestant1Name: input.artistName,
        });
        return { success: true };
      }),
  }),

  // -- Live Chat ------------------------------------------------
  chat: router({
    getHistory: publicProcedure
      .input(z.object({ room: z.enum(["music_wars", "music_review"]) }))
      .query(async ({ input }) => {
        return getChatMessages(input.room, 50);
      }),

    deleteMessage: adminProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ input }) => {
        await deleteChatMessage(input.id);
        return { success: true };
      }),
  }),

  // -- Site Settings (admin) ------------------------------------
  settings: router({
    getAll: publicProcedure.query(async () => {
      return getAllSettings();
    }),

    set: adminProcedure
      .input(z.object({ key: z.string(), value: z.string() }))
      .mutation(async ({ input }) => {
        await setSetting(input.key, input.value);
        return { success: true };
      }),
  }),

  // -- Judge Applications -------------------------------------
  judgeApps: router({
    // User applies to become a judge
    submitApplication: protectedProcedure
      .input(z.object({ reason: z.string().max(512).optional() }))
      .mutation(async ({ ctx, input }) => {
        // Pass user's artistName from their profile
        const profile = await getArtistProfile(ctx.user.id);
        const artistName = profile?.artistName ?? ctx.user.name ?? null;
        await applyAsJudge(ctx.user.id, artistName, input.reason ?? null);
        return { success: true };
      }),

    // Get own application status
    getMine: protectedProcedure.query(async ({ ctx }) => {
      return getUserJudgeApplication(ctx.user.id);
    }),

    // Admin: list all pending applications
    listPending: adminProcedure.query(async () => {
      return getPendingJudgeApplications();
    }),

    // Admin: approve or reject an application by application ID
    review: adminProcedure
      .input(z.object({
        applicationId: z.number(),
        approved: z.boolean(),
      }))
      .mutation(async ({ input }) => {
        const status = input.approved ? "approved" : "rejected";
        await reviewJudgeApplication(input.applicationId, status);
        return { success: true };
      }),
  }),

  // -- User Role Management (admin-only) ------------------------
  users: router({
    // List relevant users (on wheel OR applied as judge) — admin only
    list: adminProcedure.query(async () => {
      return getRelevantUsers();
    }),

    // List ALL users (admin only, for full management)
    listAll: adminProcedure.query(async () => {
      return getAllUsers(500);
    }),

    // Promote/demote a user's role (admin only)
    setRole: adminProcedure
      .input(z.object({
        userId: z.number(),
        role: z.enum(["user", "judge", "contestant", "admin"]),
      }))
      .mutation(async ({ input }) => {
        await setUserRole(input.userId, input.role);
        return { success: true };
      }),
    // Grant any account labels including VERIFIED, ADMIN/JUDGE (admin only)
    setAccountLabels: adminProcedure
      .input(z.object({
        userId: z.number(),
        labels: z.array(z.enum(["fan", "artist", "producer", "videographer", "blogger", "brand_owner", "audio_engineer", "judge", "admin", "verified"])),
      }))
      .mutation(async ({ input }) => {
        await setAccountLabelsAdmin(input.userId, input.labels);
        return { success: true };
      }),

    // Admin: modify any user's stats (full control)
    modifyStats: adminProcedure
      .input(z.object({
        userId: z.number(),
        artistXP: z.number().optional(),
        fanXP: z.number().optional(),
        battleWins: z.number().optional(),
        battleLosses: z.number().optional(),
        fireVotes: z.number().optional(),
        trashVotes: z.number().optional(),
      }))
      .mutation(async ({ input, ctx }) => {
        const db = await getDb();
        if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
        
        const updates: Record<string, number> = {};
        if (input.artistXP !== undefined) updates.artistXP = input.artistXP;
        if (input.fanXP !== undefined) updates.fanXP = input.fanXP;
        if (input.battleWins !== undefined) updates.battleWins = input.battleWins;
        if (input.battleLosses !== undefined) updates.battleLosses = input.battleLosses;
        if (input.fireVotes !== undefined) updates.fireVotes = input.fireVotes;
        if (input.trashVotes !== undefined) updates.trashVotes = input.trashVotes;
        
        if (Object.keys(updates).length === 0) {
          throw new TRPCError({ code: 'BAD_REQUEST', message: 'No stats to modify' });
        }
        
        await db.update(users).set(updates).where(eq(users.id, input.userId));
        
        return { success: true, modified: Object.keys(updates) };
      }),
  }),

  // -- Players / War Stats ------------------------------------
  players: router({
    // Get all players with lifetime + current war stats
    withStats: publicProcedure.query(async () => {
      return getPlayersWithStats();
    }),

    // Get current war session number
    currentWarSession: publicProcedure.query(async () => {
      const session = await getCurrentWarSession();
      return { session };
    }),
  }),

  // -- Live Voting ----------------------------------------------
  voting: router({
    // Get current active battle
    getActiveBattle: publicProcedure.query(async () => {
      return getActiveBattle();
    }),

    // Get live vote results for a battle
    getResults: publicProcedure
      .input(z.object({ battleId: z.number() }))
      .query(async ({ input }) => {
        return getVoteResults(input.battleId);
      }),

    // Get current user's vote for a battle
    getMyVote: protectedProcedure
      .input(z.object({ battleId: z.number() }))
      .query(async ({ ctx, input }) => {
        return getUserVote(input.battleId, ctx.user.id);
      }),

    // Cast a vote (all voters = weight 1, judges shown with JUDGE badge for transparency)
    cast: protectedProcedure
      .input(z.object({
        battleId: z.number(),
        candidate: z.enum(["contestant1", "contestant2", "contestant3"]),
      }))
      .mutation(async ({ ctx, input }) => {
        const weight = 1; // all votes equal weight
        const voterRole = ctx.user.role === "judge" ? "judge" : ctx.user.role === "admin" ? "admin" : "user";
        await castVote({
          battleId: input.battleId,
          voterId: ctx.user.id,
          voterRole,
          candidate: input.candidate,
          weight,
          voterName: ctx.user.name ?? ctx.user.email ?? "Anonymous",
        });
        // Award fan XP for casting a battle vote
        awardXP(ctx.user.id, "vote_cast").catch(() => {});
        return { success: true, weight };
      }),

    // Admin: set the active battle matchup
    setActiveBattle: adminProcedure
      .input(z.object({
        contestant1Name: z.string().min(1).max(128),
        contestant1SongTitle: z.string().max(128).optional(),
        contestant1SongUrl: z.string().max(512).optional(),
        contestant2Name: z.string().min(1).max(128),
        contestant2SongTitle: z.string().max(128).optional(),
        contestant2SongUrl: z.string().max(512).optional(),
        contestant3Name: z.string().max(128).optional(),
        contestant3SongTitle: z.string().max(128).optional(),
        contestant3SongUrl: z.string().max(512).optional(),
        isTripleThreat: z.boolean().optional(),
        roundNumber: z.number().default(1),
        status: z.enum(["pending", "voting", "closed"]).default("voting"),
      }))
      .mutation(async ({ input }) => {
        await setActiveBattle({
          contestant1Name: input.contestant1Name,
          contestant1SongTitle: input.contestant1SongTitle ?? null,
          contestant1SongUrl: input.contestant1SongUrl ?? null,
          contestant2Name: input.contestant2Name,
          contestant2SongTitle: input.contestant2SongTitle ?? null,
          contestant2SongUrl: input.contestant2SongUrl ?? null,
          contestant3Name: input.contestant3Name ?? null,
          contestant3SongTitle: input.contestant3SongTitle ?? null,
          contestant3SongUrl: input.contestant3SongUrl ?? null,
          isTripleThreat: input.isTripleThreat ?? !!input.contestant3Name,
          roundNumber: input.roundNumber,
          status: input.status,
        });
        return { success: true };
      }),

    // Admin: clear all votes for a battle
    clearVotes: adminProcedure
      .input(z.object({ battleId: z.number() }))
      .mutation(async ({ input }) => {
        await clearBattleVotes(input.battleId);
        return { success: true };
      }),
  }),

  // -- Live Radio (admin-controlled broadcast) -----------------
  radio: router({
    // Public: get current live radio state + queue
    getState: publicProcedure.query(async () => {
      const [state, queue] = await Promise.all([getLiveRadioState(), getLiveRadioQueue()]);
      return { state: state ?? null, queue };
    }),

    // Admin: add a submission to the live radio queue
    addTrack: adminProcedure
      .input(z.object({
        title: z.string().min(1).max(256),
        artistName: z.string().min(1).max(128),
        fileKey: z.string().max(512).optional(),
        externalUrl: z.string().max(512).optional(),
        sourceType: z.enum(["upload", "youtube", "external"]).default("upload"),
        submissionId: z.number().optional(),
      }))
      .mutation(async ({ input }) => {
        await addToLiveRadioQueue({
          title: input.title,
          artistName: input.artistName,
          fileKey: input.fileKey ?? null,
          externalUrl: input.externalUrl ?? null,
          sourceType: input.sourceType,
          submissionId: input.submissionId ?? null,
        });
        return { success: true };
      }),

    // Admin: remove a track from the queue
    removeTrack: adminProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ input }) => {
        await removeFromLiveRadioQueue(input.id);
        return { success: true };
      }),

    // Admin: clear entire queue
    clearQueue: adminProcedure.mutation(async () => {
      await clearLiveRadioQueue();
      return { success: true };
    }),

    // Admin: set current playing track (starts live radio)
    setCurrentTrack: adminProcedure
      .input(z.object({ trackId: z.number().nullable() }))
      .mutation(async ({ ctx, input }) => {
        await setLiveRadioCurrentTrack(input.trackId);
        // Broadcast to all clients via socket
        const io = (ctx.req as any).app?.io;
        if (io) io.emit("radio:state_change", { trackId: input.trackId });
        return { success: true };
      }),

    // Admin: pause/resume
    setPaused: adminProcedure
      .input(z.object({ isPaused: z.boolean() }))
      .mutation(async ({ ctx, input }) => {
        await setLiveRadioPaused(input.isPaused);
        const io = (ctx.req as any).app?.io;
        if (io) io.emit("radio:state_change", { isPaused: input.isPaused });
        return { success: true };
      }),

    // Admin: stop live radio
    stop: adminProcedure.mutation(async ({ ctx }) => {
      await stopLiveRadio();
      const io = (ctx.req as any).app?.io;
      if (io) io.emit("radio:state_change", { isActive: false });
      return { success: true };
    }),

    // Get presigned URL for a live radio track
    getTrackUrl: publicProcedure
      .input(z.object({ fileKey: z.string() }))
      .query(async ({ input }) => {
        const url = await storageGetSignedUrl(input.fileKey);
        return { url };
      }),
  }),

  // -- Forum --------------------------------------------------
  forum: router({
    // Get posts (optionally filtered by category)
    getPosts: publicProcedure
      .input(z.object({
        category: z.string().optional(),
        limit: z.number().min(1).max(100).default(30),
        offset: z.number().min(0).default(0),
      }))
      .query(async ({ input }) => {
        const rows = await getForumPosts(input.category, input.limit, input.offset);
        const postIds = rows.map(r => r.post.id);
        const reactions = await getForumReactionCounts("post", postIds);
        return rows.map(r => ({
          ...r.post,
          author: r.author,
          upvotes: reactions[r.post.id]?.upvote ?? 0,
          downvotes: reactions[r.post.id]?.downvote ?? 0,
        }));
      }),

    // Get a single post with comments
    getPost: publicProcedure
      .input(z.object({ id: z.number() }))
      .query(async ({ ctx, input }) => {
        const row = await getForumPostById(input.id);
        if (!row) throw new TRPCError({ code: "NOT_FOUND" });
        const comments = await getForumComments(input.id);
        const commentIds = comments.map(c => c.comment.id);
        const [postReactions, commentReactions] = await Promise.all([
          getForumReactionCounts("post", [input.id]),
          getForumReactionCounts("comment", commentIds),
        ]);
        let myPostReaction: string | undefined;
        let myCommentReactions: Record<number, string> = {};
        if (ctx.user) {
          const [mpr, mcr] = await Promise.all([
            getUserForumReactions(ctx.user.id, "post", [input.id]),
            getUserForumReactions(ctx.user.id, "comment", commentIds),
          ]);
          myPostReaction = mpr[input.id];
          myCommentReactions = mcr;
        }
        return {
          ...row.post,
          author: row.author,
          upvotes: postReactions[input.id]?.upvote ?? 0,
          downvotes: postReactions[input.id]?.downvote ?? 0,
          myReaction: myPostReaction ?? null,
          comments: comments.map(c => ({
            ...c.comment,
            author: c.author,
            upvotes: commentReactions[c.comment.id]?.upvote ?? 0,
            downvotes: commentReactions[c.comment.id]?.downvote ?? 0,
            myReaction: myCommentReactions[c.comment.id] ?? null,
          })),
        };
      }),

    // Upload audio attachment for a forum post or comment
    uploadAudio: protectedProcedure
      .input(z.object({
        fileName: z.string(),
        fileBase64: z.string(),
        mimeType: z.string().default("audio/mpeg"),
        title: z.string().max(256).optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        const buffer = Buffer.from(input.fileBase64, "base64");
        if (buffer.length > 15 * 1024 * 1024) {
          throw new TRPCError({ code: "PAYLOAD_TOO_LARGE", message: "File must be under 15MB" });
        }
        const ext = input.fileName.split(".").pop() || "mp3";
        const key = `forum-audio/${ctx.user.id}/${Date.now()}.${ext}`;
        const { url } = await storagePut(key, buffer, input.mimeType);
        return { url, title: input.title ?? input.fileName };
      }),

    // Create a post (requires login)
    createPost: protectedProcedure
      .input(z.object({
        title: z.string().min(1).max(256),
        body: z.string().min(1).max(10000),
        category: z.enum(["general", "music", "battles", "news", "feedback"]).default("general"),
        audioUrl: z.string().max(1024).optional(),
        audioTitle: z.string().max(256).optional(),
      }))
      .mutation(async ({ ctx, input }) => {
         await createForumPost({
          userId: ctx.user.id,
          title: input.title,
          body: input.body,
          category: input.category,
          audioUrl: input.audioUrl ?? null,
          audioTitle: input.audioTitle ?? null,
        });
        // Award XP for creating a forum post
        awardXP(ctx.user.id, "forum_post").catch(() => {});
        return { success: true };
      }),
    // Delete a post (own post or admin)
    deletePost: protectedProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ ctx, input }) => {
        const row = await getForumPostById(input.id);
        if (!row) throw new TRPCError({ code: "NOT_FOUND" });
        if (row.post.userId !== ctx.user.id && ctx.user.role !== "admin") {
          throw new TRPCError({ code: "FORBIDDEN" });
        }
        await deleteForumPost(input.id);
        return { success: true };
      }),

    // Create a comment
    createComment: protectedProcedure
      .input(z.object({
        postId: z.number(),
        body: z.string().min(1).max(2000),
        parentId: z.number().optional(),
        audioUrl: z.string().max(1024).optional(),
        audioTitle: z.string().max(256).optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        await createForumComment({
          postId: input.postId,
          userId: ctx.user.id,
          body: input.body,
          parentId: input.parentId ?? null,
          audioUrl: input.audioUrl ?? null,
          audioTitle: input.audioTitle ?? null,
        });
        // Award XP for commenting on a forum post
        awardXP(ctx.user.id, "forum_comment").catch(() => {});
        return { success: true };
      }),
    // Delete a comment (own or admin))
    deleteComment: protectedProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ ctx, input }) => {
        const comments = await getForumComments(0); // we need to look up by id
        // Just delete — server will check ownership via DB
        await deleteForumComment(input.id);
        return { success: true };
      }),

    // React to a post or comment
    react: protectedProcedure
      .input(z.object({
        targetType: z.enum(["post", "comment"]),
        targetId: z.number(),
        reaction: z.enum(["upvote", "downvote"]),
      }))
      .mutation(async ({ ctx, input }) => {
        const result = await reactToForumItem(ctx.user.id, input.targetType, input.targetId, input.reaction);
        if (result.action === "added" && input.targetType === "post" && input.reaction === "upvote") {
          try {
            const db = await getDb();
            if (!db) throw new Error("DB not available");
            const { notifications: notifTable, forumPosts } = await import('../drizzle/schema');
            const [post] = await db.select({ userId: forumPosts.userId, title: forumPosts.title })
              .from(forumPosts)
              .where(eq(forumPosts.id, input.targetId))
              .limit(1);
            if (post?.userId && post.userId !== ctx.user.id) {
              const actorName = ctx.user.artistName || ctx.user.name || `User${ctx.user.id}`;
              await db.insert(notifTable).values({
                userId: post.userId,
                type: "forum_like",
                title: "Your post got an upvote",
                body: `${actorName} upvoted “${post.title}”.`,
                link: "/forum",
              });
            }
          } catch {}
        }
        // Award fan XP for reacting to forum content
        awardXP(ctx.user.id, "vote_cast", { amount: 1 }).catch(() => {});
        return result;
      }),
  }),

  // -- Search --------------------------------------------------
  search: router({
    users: publicProcedure
      .input(z.object({ query: z.string().min(1).max(128) }))
      .query(async ({ input }) => {
        return searchUsers(input.query, 20);
      }),

    songs: publicProcedure
      .input(z.object({ query: z.string().min(1).max(128) }))
      .query(async ({ input }) => {
        return searchSongs(input.query, 20);
      }),
  }),

  // -- Combined Leaderboard ------------------------------------
  leaderboard: router({
    combined: publicProcedure
      .input(z.object({ timeframe: z.enum(["all", "monthly", "weekly"]).default("all"), city: z.string().optional() }).optional())
      .query(async ({ input }) => getCombinedLeaderboard(input ?? {})),
    cities: publicProcedure.query(async () => getLeaderboardCities()),

    // Top fans by fan XP
    topFans: publicProcedure.query(async () => {
      const db = await getDb();
      if (!db) return [];
      const fans = await db
        .select({
          id: users.id,
          name: users.name,
          artistName: users.artistName,
          avatarUrl: users.avatarUrl,
          fanXP: users.fanXP,
          fanLevel: users.fanLevel,
          accountLabels: users.accountLabels,
        })
        .from(users)
        .where(sql`${users.fanXP} > 0`)
        .orderBy(drizzleDesc(users.fanXP))
        .limit(50);
      return fans.map((f, idx) => ({
        rank: idx + 1,
        id: f.id,
        displayName: f.artistName ?? f.name ?? "Anonymous",
        avatarUrl: f.avatarUrl ?? null,
        fanXP: f.fanXP ?? 0,
        fanLevel: f.fanLevel ?? "supporter",
        accountLabels: f.accountLabels ? JSON.parse(f.accountLabels) as string[] : [],
      }));
    }),

    // Record that the current user watched a live stream (awards fan XP once per session)
    recordStreamWatch: protectedProcedure.mutation(async ({ ctx }) => {
      awardXP(ctx.user.id, "stream_watch").catch(() => {});
      return { ok: true };
    }),
  }),

  // -- Next Event Scheduler (admin) -----------------------------
  events: router({
    // Get next scheduled Music Wars event
    getNext: publicProcedure.query(async () => {
      const [title, dateStr, streamUrl, isLive] = await Promise.all([
        getSetting("next_event_title"),
        getSetting("next_event_date"),
        getSetting("music_wars_stream_url"),
        getSetting("music_wars_live"),
      ]);
      return {
        title: title ?? null,
        date: dateStr ? new Date(dateStr) : null,
        streamUrl: streamUrl ?? null,
        isLive: isLive === "true",
      };
    }),

    // Admin: set next event details
    setNext: adminProcedure
      .input(z.object({
        title: z.string().min(1).max(256),
        date: z.string(), // ISO date string
        streamUrl: z.string().max(512).optional(),
      }))
      .mutation(async ({ input }) => {
        await setSetting("next_event_title", input.title);
        await setSetting("next_event_date", input.date);
        if (input.streamUrl) await setSetting("music_wars_stream_url", input.streamUrl);
        return { success: true };
      }),

     // Admin: toggle live status for Music Wars stream
    setLive: adminProcedure
      .input(z.object({ isLive: z.boolean(), streamUrl: z.string().max(512).optional() }))
      .mutation(async ({ input }) => {
        await setSetting("music_wars_live", String(input.isLive));
        if (input.streamUrl) await setSetting("music_wars_stream_url", input.streamUrl);
        return { success: true };
      }),
  }),

  // -- Admin Moderation ----------------------------------------
  moderation: router({
    // Get moderation logs
    getLogs: adminProcedure
      .input(z.object({ limit: z.number().min(1).max(500).default(100) }))
      .query(async ({ input }) => getModerationLogs(input.limit)),

    // Delete a forum post (admin override, with log)
    deleteForumPost: adminProcedure
      .input(z.object({ id: z.number(), reason: z.string().max(256).optional() }))
      .mutation(async ({ ctx, input }) => {
        const row = await getForumPostById(input.id);
        if (!row) throw new TRPCError({ code: "NOT_FOUND" });
        await createModerationLog({
          adminId: ctx.user.id,
          adminName: ctx.user.name ?? "Admin",
          action: "delete_forum_post",
          targetType: "forum_post",
          targetId: input.id,
          targetPreview: row.post.title.slice(0, 256),
          reason: input.reason,
        });
        await deleteForumPost(input.id);
        return { success: true };
      }),

    // Delete a forum comment (admin override, with log)
    deleteForumComment: adminProcedure
      .input(z.object({ id: z.number(), reason: z.string().max(256).optional() }))
      .mutation(async ({ ctx, input }) => {
        await createModerationLog({
          adminId: ctx.user.id,
          adminName: ctx.user.name ?? "Admin",
          action: "delete_forum_comment",
          targetType: "forum_comment",
          targetId: input.id,
          targetPreview: undefined,
          reason: input.reason,
        });
        await deleteForumComment(input.id);
        return { success: true };
      }),

    // Delete a chat message (admin override, with log)
    deleteChatMessage: adminProcedure
      .input(z.object({ id: z.number(), reason: z.string().max(256).optional() }))
      .mutation(async ({ ctx, input }) => {
        await createModerationLog({
          adminId: ctx.user.id,
          adminName: ctx.user.name ?? "Admin",
          action: "delete_chat_message",
          targetType: "chat_message",
          targetId: input.id,
          reason: input.reason,
        });
        await deleteChatMessage(input.id);
        return { success: true };
      }),

    // Remove a review submission (admin override, with log)
    removeSubmission: adminProcedure
      .input(z.object({ id: z.number(), reason: z.string().max(256).optional() }))
      .mutation(async ({ ctx, input }) => {
        await createModerationLog({
          adminId: ctx.user.id,
          adminName: ctx.user.name ?? "Admin",
          action: "remove_submission",
          targetType: "review_submission",
          targetId: input.id,
          reason: input.reason,
        });
        await updateSubmissionStatus(input.id, "removed");
        return { success: true };
      }),

    // Remove a wheel entry (admin override, with log)
    removeWheelEntry: adminProcedure
      .input(z.object({ id: z.number(), reason: z.string().max(256).optional() }))
      .mutation(async ({ ctx, input }) => {
        await createModerationLog({
          adminId: ctx.user.id,
          adminName: ctx.user.name ?? "Admin",
          action: "remove_wheel_entry",
          targetType: "wheel_entry",
          targetId: input.id,
          reason: input.reason,
        });
        await updateWheelEntryStatus(input.id, "removed");
        return { success: true };
      }),
  }),
  // ── Admin Panel ─────────────────────────────────────────────────────────────
  // Define adminProcedure if not already defined
  admin: router({
    getChatGPTActionConfig: adminProcedure.query(() => ({
      apiKey: getChatGPTActionApiKey(),
      openApiUrl: "https://murdermittenmedia.com/api/chatgpt/openapi.json",
      endpointUrl: "https://murdermittenmedia.com/api/chatgpt/editorial-drafts",
    })),
    getMcpConfig: adminProcedure.query(async () => ({
      url: "https://murdermittenmedia.com/api/mcp",
      protocol: "Streamable HTTP",
      tool: "create_editorial_draft",
      configured: Boolean(await getMcpApiKey()),
      apiKey: await getMcpApiKey(),
    })),
    rotateMcpKey: adminProcedure.mutation(async () => ({
      apiKey: await rotateMcpApiKey(),
      rotatedAt: new Date().toISOString(),
    })),
    // Analytics overview
    analytics: adminProcedure.query(async () => {
      return getAdminAnalytics();
    }),

    // Editorial news desk — admins can paste, format, illustrate, and publish articles.
    listArticles: adminProcedure.query(async () => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      return db.select().from(articles).orderBy(desc(articles.updatedAt));
    }),
      uploadArticleImage: adminProcedure
        .input(z.object({
        base64: z.string().max(8_000_000),
        mimeType: z.enum(["image/jpeg", "image/png", "image/webp", "image/gif"]),
        kind: z.enum(["header", "gallery"]).default("gallery"),
      }))
      .mutation(async ({ input, ctx }) => {
        const buffer = Buffer.from(input.base64, "base64");
        if (buffer.length > 6 * 1024 * 1024) throw new TRPCError({ code: "PAYLOAD_TOO_LARGE", message: "Image must be under 6MB" });
        const extension = input.mimeType.split("/")[1].replace("jpeg", "jpg");
        const key = `editorial/${ctx.user.id}/${input.kind}-${Date.now()}.${extension}`;
        return storagePut(key, buffer, input.mimeType);
      }),
    generateArticleDraft: adminProcedure
      .input(z.object({ sourceText: z.string().trim().min(20, "Paste notes, a transcript, or an article brief first.").max(60_000) }))
      .mutation(async ({ input }) => {
        const suppliedLinks = parsePastedArticleLinks(input.sourceText);
        const allowedUrls = new Set(suppliedLinks.map(link => link.url));
        const result = await invokeLLM({
          model: "gpt-5-mini",
          messages: [
            {
              role: "system",
              content: "You are the Murder Mitten Media editorial desk assistant. Turn the supplied notes, transcript, or brief into a publishable, accurate article draft. Use only facts present in the source; do not invent quotes, dates, releases, affiliations, achievements, or links. Write in a confident, professional Michigan music and culture publication voice. Return Markdown body text with useful ## section headings when the source supports them. Extract every source URL into catalogLinks, preserving labels when present. Never create, modify, or guess a URL. If a field is not supported by the source, return an empty string or empty array. Keep the headline specific and the SEO fields concise.",
            },
            { role: "user", content: `Fill the Editorial Desk form from this source material:\n\n${input.sourceText}` },
          ],
          outputSchema: {
            name: "editorial_article_draft",
            strict: true,
            schema: {
              type: "object",
              properties: {
                artistName: { type: "string" },
                title: { type: "string" },
                content: { type: "string" },
                catalogLinks: { type: "array", items: { type: "object", properties: { url: { type: "string" }, label: { type: "string" } }, required: ["url", "label"], additionalProperties: false }, maxItems: 48 },
                thumbnailUrl: { type: "string" },
                referenceImages: { type: "array", items: { type: "string" }, maxItems: 12 },
                keywords: { type: "string" },
                seoTitle: { type: "string" },
                seoDescription: { type: "string" },
              },
              required: ["artistName", "title", "content", "catalogLinks", "thumbnailUrl", "referenceImages", "keywords", "seoTitle", "seoDescription"],
              additionalProperties: false,
            },
          },
        });
        const raw = result.choices[0]?.message.content;
        let draft: any;
        try { draft = typeof raw === "string" ? JSON.parse(raw) : null; } catch { draft = null; }
        if (!draft || typeof draft.artistName !== "string" || typeof draft.title !== "string" || typeof draft.content !== "string" || !Array.isArray(draft.catalogLinks)) {
          throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "ChatGPT returned an incomplete article draft. Please try again." });
        }
        const catalogLinks = draft.catalogLinks
          .filter((link: any) => link && typeof link.url === "string" && allowedUrls.has(link.url))
          .map((link: any) => ({ url: link.url, ...(typeof link.label === "string" && link.label.trim() ? { label: link.label.trim().slice(0, 80) } : {}) }));
        const referenceImages = Array.isArray(draft.referenceImages) ? draft.referenceImages.filter((url: unknown) => typeof url === "string" && /^https?:\/\//i.test(url)).slice(0, 12) : [];
        return {
          artistName: draft.artistName.trim().slice(0, 256),
          title: draft.title.trim().slice(0, 512),
          content: draft.content.trim().slice(0, 200_000),
          catalogLinks,
          thumbnailUrl: typeof draft.thumbnailUrl === "string" && /^https?:\/\//i.test(draft.thumbnailUrl) ? draft.thumbnailUrl.trim().slice(0, 512) : "",
          referenceImages,
          keywords: typeof draft.keywords === "string" ? draft.keywords.trim().slice(0, 5000) : "",
          seoTitle: typeof draft.seoTitle === "string" ? draft.seoTitle.trim().slice(0, 160) : "",
          seoDescription: typeof draft.seoDescription === "string" ? draft.seoDescription.trim().slice(0, 160) : "",
        };
      }),
      saveArticle: adminProcedure
      .input(z.object({
        id: z.number().int().positive().optional(),
        artistName: z.string().trim().max(256).default(""),
        catalogLinks: z.preprocess(
          value => typeof value === "string" ? parsePastedArticleLinks(value) : value,
          z.array(z.object({ url: z.string().trim().url(), label: z.string().trim().max(80).optional(), artworkUrl: z.string().trim().url().max(512).optional() })).max(48).default([]),
        ),
        title: z.string().trim().min(1).max(512),
        caption: z.string().trim().max(10000).default(""),
        content: z.string().trim().max(200000).default(""),
        thumbnailUrl: z.string().trim().max(512).default(""),
        referenceImages: z.array(z.string().trim().url()).max(12).default([]),
        keywords: z.string().trim().max(5000).default(""),
        seoTitle: z.string().trim().max(160).default(""),
        seoDescription: z.string().trim().max(160).default(""),
        publishedAt: z.coerce.date().nullable().optional(),
        isPublished: z.boolean().default(false),
      }))
      .mutation(async ({ input }) => {
        const db = await getDb();
        if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
        const values = {
          artistName: input.artistName || null,
          catalogLinks: JSON.stringify(normalizeArticleCatalogLinks(input.catalogLinks)),
          title: input.title,
          caption: input.caption || input.title,
          content: input.content || null,
          referenceImages: input.referenceImages.length ? JSON.stringify(input.referenceImages) : null,
          thumbnailUrl: input.thumbnailUrl || null,
          keywords: input.keywords || null,
          seoTitle: input.seoTitle || input.title.slice(0, 160),
          seoDescription: input.seoDescription || (input.caption || input.title).slice(0, 160),
          isPublished: input.isPublished,
          publishedAt: input.isPublished ? (input.publishedAt ?? new Date()) : null,
          updatedAt: new Date(),
        };
        if (input.id) {
          await db.update(articles).set(values).where(eq(articles.id, input.id));
          return { id: input.id, slug: (await getArticleBySlug((await getArticleById(input.id))?.slug ?? ""))?.slug ?? null };
        }
        const slug = await generateSlug(input.title);
        const instagramPostId = `manual-${Date.now()}-${randomBytes(4).toString("hex")}`;
        const result = await db.insert(articles).values({
          ...values,
          instagramPostId,
          slug,
          mediaType: "ARTICLE",
          publishedAt: input.isPublished ? (input.publishedAt ?? new Date()) : null,
        });
        return { id: Number((result as any)[0]?.insertId ?? 0), slug };
      }),
    deleteArticle: adminProcedure
      .input(z.object({ id: z.number().int().positive() }))
      .mutation(async ({ input }) => {
        const db = await getDb();
        if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
        await db.delete(articles).where(eq(articles.id, input.id));
        return { success: true };
      }),

    // User management — paginated list with server-side search
    listUsers: adminProcedure
      .input(z.object({
        search: z.string().optional(),
        page: z.number().int().min(1).default(1),
        pageSize: z.number().int().min(1).max(100).default(25),
      }))
      .query(async ({ input }) => {
        return getAllUsersPage(input);
      }),

    // Change user role
    setRole: adminProcedure
      .input(z.object({ userId: z.number(), role: z.enum(["user", "judge", "contestant", "admin"]) }))
      .mutation(async ({ input }) => {
        await setUserRole(input.userId, input.role);
        return { success: true };
      }),

    // Promote user to judge with CashApp payment verification
    promoteToJudge: adminProcedure
      .input(z.object({
        userId: z.number(),
        cashappReceiptUrl: z.string().url("Invalid CashApp receipt URL"),
      }))
      .mutation(async ({ input, ctx }) => {
        const db = await getDb();
        if (!db) throw new Error("Database unavailable");
        
        // Update user role to judge and store receipt URL
        await db.update(users).set({
          role: "judge",
          cashappPaymentReceiptUrl: input.cashappReceiptUrl,
          judgeVerifiedAt: new Date(),
        }).where(eq(users.id, input.userId));
        
        // Log the promotion
        await createModerationLog({
          adminId: ctx.user.id,
          adminName: ctx.user.name ?? "Admin",
          action: "promote_to_judge",
          targetType: "user",
          targetId: input.userId,
          reason: `CashApp receipt: ${input.cashappReceiptUrl}`,
        });
        
        return { success: true };
      }),

    // Revoke judge access
    revokeJudgeAccess: adminProcedure
      .input(z.object({ userId: z.number() }))
      .mutation(async ({ input, ctx }) => {
        const db = await getDb();
        if (!db) throw new Error("Database unavailable");
        
        // Demote user back to regular user
        await db.update(users).set({
          role: "user",
          cashappPaymentReceiptUrl: null,
          judgeVerifiedAt: null,
        }).where(eq(users.id, input.userId));
        
        // Log the revocation
        await createModerationLog({
          adminId: ctx.user.id,
          adminName: ctx.user.name ?? "Admin",
          action: "revoke_judge_access",
          targetType: "user",
          targetId: input.userId,
        });
        
        return { success: true };
      }),

    // Ban a user
    banUser: adminProcedure
      .input(z.object({ userId: z.number(), reason: z.string().optional() }))
      .mutation(async ({ input, ctx }) => {
        await banUser(input.userId, input.reason ?? null);
        await createModerationLog({
          adminId: ctx.user.id,
          adminName: ctx.user.name ?? "Admin",
          action: "ban_user",
          targetType: "user",
          targetId: input.userId,
          reason: input.reason,
        });
        return { success: true };
      }),

    // Unban a user
    unbanUser: adminProcedure
      .input(z.object({ userId: z.number() }))
      .mutation(async ({ input, ctx }) => {
        await unbanUser(input.userId);
        await createModerationLog({
          adminId: ctx.user.id,
          adminName: ctx.user.name ?? "Admin",
          action: "unban_user",
          targetType: "user",
          targetId: input.userId,
        });
        return { success: true };
      }),

    // Promo orders — skip-the-line submissions
    skipOrders: adminProcedure.query(async () => {
      return getSkipLineOrders();
    }),

    // Promo orders — paid wheel entries
    wheelOrders: adminProcedure.query(async () => {
      return getWheelPaidOrders();
    }),

    // Confirm skip payment
    confirmSkip: adminProcedure
      .input(z.object({ submissionId: z.number() }))
      .mutation(async ({ input }) => {
        await confirmSkipPayment(input.submissionId);
        return { success: true };
      }),

    addLineSkips: adminProcedure
      .input(z.object({ userId: z.number().int().positive(), amount: z.number().int().min(1).max(1000) }))
      .mutation(async ({ input }) => {
        await grantLineSkipCredits(input.userId, input.amount);
        return { success: true as const, amount: input.amount };
      }),

    // Confirm wheel payment
    confirmWheelPayment: adminProcedure
      .input(z.object({ entryId: z.number() }))
      .mutation(async ({ input }) => {
        await confirmWheelPayment(input.entryId);
        return { success: true };
      }),

    // Get pending paid submissions
    getPendingPaidSubmissions: adminProcedure.query(async () => {
      const db = await getDb();
      if (!db) throw new Error("Database unavailable");
      const rows = await db.select().from(reviewSubmissions).where(
        and(
          eq(reviewSubmissions.isPaidSubmission, true),
          eq(reviewSubmissions.paidSubmissionConfirmed, false)
        )
      ).orderBy(desc(reviewSubmissions.createdAt));
      return rows.map(r => ({
        id: r.id,
        songTitle: r.songTitle,
        artistName: r.artistName,
        paidSubmissionType: r.paidSubmissionType,
        createdAt: r.createdAt,
        contactInfo: r.contactInfo,
      }));
    }),

    // Confirm paid submission
    confirmPaidSubmission: adminProcedure
      .input(z.object({ submissionId: z.number() }))
      .mutation(async ({ input }) => {
        await confirmPaidSubmission(input.submissionId);
        return { success: true };
      }),

    // Reject paid submission
    rejectPaidSubmission: adminProcedure
      .input(z.object({ submissionId: z.number() }))
      .mutation(async ({ input }) => {
        const db = await getDb();
        if (!db) throw new Error("Database unavailable");
        await db.delete(reviewSubmissions).where(eq(reviewSubmissions.id, input.submissionId));
        return { success: true };
      }),

    // Site settings — get all
    getSettings: adminProcedure.query(async () => {
      return getAllSettings();
    }),

    // Site settings — set a key
    setSetting: adminProcedure
      .input(z.object({ key: z.string(), value: z.string() }))
      .mutation(async ({ input }) => {
        await setSetting(input.key, input.value);
        return { success: true };
      }),

    // Artist of the week — get all
    getArtistsOfWeek: adminProcedure.query(async () => {
      return getAllArtistsOfWeek();
    }),

    // Artist of the week — set new
    setArtistOfWeek: adminProcedure
      .input(z.object({
        artistName: z.string(),
        bio: z.string().optional(),
        imageUrl: z.string().optional(),
        instagramUrl: z.string().optional(),
        youtubeUrl: z.string().optional(),
        spotifyUrl: z.string().optional(),
        featuredVideoId: z.string().optional(),
        audioTrackUrl: z.string().optional(),
        audioTrackTitle: z.string().optional(),
      }))
      .mutation(async ({ input }) => {
        await upsertArtistOfWeek(input);
        return { success: true };
      }),

    // Moderation logs
    moderationLogs: adminProcedure.query(async () => {
      return getModerationLogs(200);
    }),

    // Judge applications — list pending
    judgeApplications: adminProcedure.query(async () => {
      return getPendingJudgeApplications();
    }),

    // Judge applications — approve or reject
    reviewJudgeApp: adminProcedure
      .input(z.object({ applicationId: z.number(), status: z.enum(["approved", "rejected"]) }))
      .mutation(async ({ input }) => {
        await reviewJudgeApplication(input.applicationId, input.status);
        return { success: true };
      }),

    // Danger Zone — hard-delete a user and all their data
    deleteUser: adminProcedure
      .input(z.object({ userId: z.number() }))
      .mutation(async ({ input, ctx }) => {
        if (input.userId === ctx.user.id) throw new TRPCError({ code: "BAD_REQUEST", message: "You cannot delete your own account" });
        await deleteUser(input.userId);
        await createModerationLog({
          adminId: ctx.user.id,
          adminName: ctx.user.name ?? "Admin",
          action: "delete_user",
          targetType: "user",
          targetId: input.userId,
          reason: "Admin hard-delete",
        });
        return { success: true };
      }),

    // Danger Zone — reset all stats (battle records, votes, fire/trash counts, song reactions)
    resetAllStats: adminProcedure
      .mutation(async ({ ctx }) => {
        await resetAllStats();
        await createModerationLog({
          adminId: ctx.user.id,
          adminName: ctx.user.name ?? "Admin",
          action: "reset_all_stats",
          targetType: "user",
          targetId: 0,
          reason: "Admin reset all stats",
        });
        return { success: true };
      }),

    // Danger Zone — reset all submissions (review queue + wheel entries + votes + active battle)
    resetAllSubmissions: adminProcedure
      .mutation(async ({ ctx }) => {
        await resetAllSubmissions();
        await createModerationLog({
          adminId: ctx.user.id,
          adminName: ctx.user.name ?? "Admin",
          action: "reset_all_submissions",
          targetType: "user",
          targetId: 0,
          reason: "Admin reset all submissions",
        });
        return { success: true };
      }),
    // Grant any account labels including VERIFIED, ADMIN/JUDGE (admin only)
    setAccountLabels: adminProcedure
      .input(z.object({
        userId: z.number(),
        labels: z.array(z.enum(["fan", "artist", "producer", "videographer", "blogger", "brand_owner", "audio_engineer", "judge", "admin", "verified"])),
      }))
      .mutation(async ({ input }) => {
        await setAccountLabelsAdmin(input.userId, input.labels);
        return { success: true };
      }),

    // Admin: edit user stats (xp, level, streak — stored on users table)
    adminEditUserStats: adminProcedure
      .input(z.object({
        userId: z.number(),
        xp: z.number().min(0).optional(),
        level: z.string().max(64).optional(),
        streak: z.number().min(0).optional(),
      }))
      .mutation(async ({ input }) => {
        const { getDb } = await import("./db");
        const { users } = await import("../drizzle/schema");
        const { eq } = await import("drizzle-orm");
        const db = await getDb();
        if (!db) throw new Error("Database not available");

        const updates: Record<string, any> = {};
        if (input.xp !== undefined) updates.xp = input.xp;
        if (input.level !== undefined) updates.level = input.level;
        if (input.streak !== undefined) updates.streak = input.streak;

        await db.update(users).set(updates).where(eq(users.id, input.userId));
        return { success: true };
      }),

    // Admin: clear every Fire/Trash reaction cast by one selected user
    clearUserVotes: adminProcedure
      .input(z.object({ userId: z.number().int().positive() }))
      .mutation(async ({ input }) => {
        const { getDb } = await import("./db");
        const { songReactions } = await import("../drizzle/schema");
        const { eq } = await import("drizzle-orm");
        const db = await getDb();
        if (!db) throw new Error("Database not available");
        await db.delete(songReactions).where(eq(songReactions.userId, input.userId));
        return { success: true };
      }),
    // Admin: remove a specific song from user catalogue
    adminRemoveSong: adminProcedure
      .input(z.object({ songId: z.number() }))
      .mutation(async ({ input }) => {
        const { getDb } = await import("./db");
        const { userSongs } = await import("../drizzle/schema");
        const { eq } = await import("drizzle-orm");
        const db = await getDb();
        if (!db) throw new Error("Database not available");
        await db.delete(userSongs).where(eq(userSongs.id, input.songId));
        return { success: true };
      }),

    // Admin: remove a specific Music Review submission
    adminRemoveReviewSubmission: adminProcedure
      .input(z.object({ submissionId: z.number() }))
      .mutation(async ({ input }) => {
        const { getDb } = await import("./db");
        const { reviewSubmissions } = await import("../drizzle/schema");
        const { eq } = await import("drizzle-orm");
        const db = await getDb();
        if (!db) throw new Error("Database not available");
        await db.delete(reviewSubmissions).where(eq(reviewSubmissions.id, input.submissionId));
        return { success: true };
      }),

    // Admin: get user's songs and submissions for editing
    adminGetUserData: adminProcedure
      .input(z.object({ userId: z.number() }))
      .query(async ({ input }) => {
        const { getDb } = await import("./db");
        const { userSongs, reviewSubmissions } = await import("../drizzle/schema");
        const { eq } = await import("drizzle-orm");
        const db = await getDb();
        if (!db) return { songs: [], submissions: [] };
        const songs = await db.select().from(userSongs).where(eq(userSongs.userId, input.userId));
        const submissions = await db.select().from(reviewSubmissions).where(eq(reviewSubmissions.userId, input.userId));
        return { songs, submissions };
      }),

    // Admin: edit fire/trash counts on a specific submission
    adminEditSubmissionStats: adminProcedure
      .input(z.object({
        submissionId: z.number(),
        fireCount: z.number().min(0),
        trashCount: z.number().min(0),
      }))
      .mutation(async ({ input }) => {
        const { getDb } = await import("./db");
        const { reviewSubmissions } = await import("../drizzle/schema");
        const { eq } = await import("drizzle-orm");
        const db = await getDb();
        if (!db) throw new Error("Database not available");
        await db.update(reviewSubmissions)
          .set({ fireCount: input.fireCount, trashCount: input.trashCount })
          .where(eq(reviewSubmissions.id, input.submissionId));
        return { success: true };
      }),
    // Admin: list all live streams with gift totals
    adminGetLiveStreams: adminProcedure
      .query(async () => {
        const db = await getDb();
        if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
        const streams = await db.select().from(liveStreams).orderBy(drizzleDesc(liveStreams.createdAt)).limit(200);
        const userIds = Array.from(new Set(streams.map(s => s.userId)));
        const streamUsers = userIds.length > 0
          ? await db.select({ id: users.id, name: users.name, artistName: users.artistName }).from(users).where(inArray(users.id, userIds))
          : [];
        const userMap = Object.fromEntries(streamUsers.map(u => [u.id, u]));
        return streams.map(s => ({ ...s, streamer: userMap[s.userId] ?? null }));
      }),

    // Admin: get full gift ledger
    adminGetGiftLedger: adminProcedure
      .input(z.object({ limit: z.number().min(1).max(500).default(200) }))
      .query(async ({ input }) => {
        const db = await getDb();
        if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
        const rows = await db.select().from(gifts).orderBy(drizzleDesc(gifts.createdAt)).limit(input.limit);
        const allUserIds = Array.from(new Set([...rows.map(g => g.fromUserId), ...rows.map(g => g.toUserId)]));
        const giftTypeIds = Array.from(new Set(rows.map(g => g.giftTypeId)));
        const [giftUsers, types] = await Promise.all([
          allUserIds.length > 0
            ? db.select({ id: users.id, name: users.name, artistName: users.artistName }).from(users).where(inArray(users.id, allUserIds))
            : Promise.resolve([]),
          giftTypeIds.length > 0
            ? db.select().from(giftTypes).where(inArray(giftTypes.id, giftTypeIds))
            : Promise.resolve([]),
        ]);
        const userMap = Object.fromEntries(giftUsers.map(u => [u.id, u]));
        const typeMap = Object.fromEntries(types.map(t => [t.id, t]));
        return rows.map(g => ({
          ...g,
          from: userMap[g.fromUserId] ?? null,
          to: userMap[g.toUserId] ?? null,
          giftType: typeMap[g.giftTypeId] ?? null,
        }));
      }),

    // Admin: get pending coin purchase requests
    adminGetCoinRequests: adminProcedure
      .query(async () => {
        const db = await getDb();
        if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
        const requests = await db.select().from(coinPurchases).orderBy(drizzleDesc(coinPurchases.createdAt)).limit(200);
        const userIds = Array.from(new Set(requests.map(r => r.userId)));
        const reqUsers = userIds.length > 0
          ? await db.select({ id: users.id, name: users.name, artistName: users.artistName }).from(users).where(inArray(users.id, userIds))
          : [];
        const userMap = Object.fromEntries(reqUsers.map(u => [u.id, u]));
        return requests.map(r => ({ ...r, user: userMap[r.userId] ?? null }));
      }),
    adminApproveCoinPurchase: adminProcedure
      .input(z.object({ purchaseId: z.number(), approve: z.boolean() }))
      .mutation(async ({ ctx, input }) => {
        const db = await getDb();
        if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
        const [purchase] = await db.select().from(coinPurchases).where(eq(coinPurchases.id, input.purchaseId)).limit(1);
        if (!purchase) throw new TRPCError({ code: "NOT_FOUND" });
        if (purchase.status !== "pending") throw new TRPCError({ code: "BAD_REQUEST", message: "Already processed" });
        const newStatus = input.approve ? "approved" : "rejected";
        await db.update(coinPurchases).set({ status: newStatus, approvedByAdminId: ctx.user.id, approvedAt: new Date() }).where(eq(coinPurchases.id, input.purchaseId));
        if (input.approve) {
          // Add coins to user balance
          const [existing] = await db.select().from(coinBalances).where(eq(coinBalances.userId, purchase.userId)).limit(1);
          if (existing) {
            await db.update(coinBalances).set({ balance: existing.balance + purchase.coins }).where(eq(coinBalances.userId, purchase.userId));
          } else {
            await db.insert(coinBalances).values({ userId: purchase.userId, balance: purchase.coins });
          }
        }
        try {
          const { notifications: notifTable } = await import('../drizzle/schema');
          await db.insert(notifTable).values({
            userId: purchase.userId,
            type: input.approve ? 'coin_purchase_approved' : 'coin_purchase_rejected',
            title: input.approve ? 'Coin purchase approved' : 'Coin purchase needs attention',
            body: input.approve
              ? `${purchase.coins.toLocaleString()} coins were added to your wallet.`
              : `Your request for ${purchase.coins.toLocaleString()} coins was rejected. Contact the team if you need help.`,
            metadata: JSON.stringify({ purchaseId: purchase.id, coins: purchase.coins, approved: input.approve, adminUserId: ctx.user.id }),
            link: '/coins',
          });
        } catch {}
        return { success: true };
      }),

    // Admin: directly add coins to a user account
    adminAddCoins: adminProcedure
      .input(z.object({ userId: z.number(), coins: z.number().min(1), reason: z.string().optional() }))
      .mutation(async ({ ctx, input }) => {
        const db = await getDb();
        if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
        const [existing] = await db.select().from(coinBalances).where(eq(coinBalances.userId, input.userId)).limit(1);
        if (existing) {
          await db.update(coinBalances).set({ balance: existing.balance + input.coins }).where(eq(coinBalances.userId, input.userId));
        } else {
          await db.insert(coinBalances).values({ userId: input.userId, balance: input.coins });
        }
        await createModerationLog({
          adminId: ctx.user.id,
          adminName: ctx.user.name ?? "Admin",
          action: "add_coins",
          targetType: "user",
          targetId: input.userId,
          reason: input.reason || `Added ${input.coins} coins`,
        });
        return { success: true };
      }),

    // Admin: mark payout as sent for a stream
    adminMarkPayoutSent: adminProcedure
      .input(z.object({ streamId: z.number() }))
      .mutation(async ({ input }) => {
        const db = await getDb();
        if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
        await db.update(liveStreams).set({ payoutStatus: "paid" }).where(eq(liveStreams.id, input.streamId));
        return { success: true };
      }),

  }),

  // -- Daily Free Promo Wheel -----
  promoWheel: router({
    // Submit user's Instagram handle to the wheel (1 free entry per day)
    submitName: protectedProcedure
      .input(z.object({
        name: z.string()
          .min(1, "Instagram handle is required")
          .max(31, "Handle too long") // @ + 30 chars
          .transform(v => v.startsWith("@") ? v : `@${v}`)
          .refine(v => /^@[a-zA-Z0-9._]{1,30}$/.test(v), {
            message: "Invalid Instagram handle. Use letters, numbers, underscores, or dots (max 30 characters)."
          })
      }))
      .mutation(async ({ input, ctx }) => {
        const existing = await getUserWheelOfNamesEntry(ctx.user.id);
        if (existing) throw new TRPCError({ code: "BAD_REQUEST", message: "You already have a free entry today. Come back tomorrow!" });
        await addWheelOfNamesEntry(ctx.user.id, input.name, false);
        return { success: true };
      }),

    // Get all current wheel entries
    getEntries: publicProcedure.query(async () => {
      return getWheelOfNamesEntries();
    }),

    // Get the last winner
    getLastWinner: publicProcedure.query(async () => {
      return getLastWheelOfNamesWinner();
    }),

    // Get today's spin result (if already spun)
    getTodaysSpin: publicProcedure.query(async () => {
      return getTodaysWheelOfNamesSpin();
    }),

    // Buy additional entries ($5 per entry)
    buyEntries: protectedProcedure
      .input(z.object({ quantity: z.number().min(1).max(100) }))
      .mutation(async ({ input, ctx }) => {
        const amountPaid = input.quantity * 500; // $5 = 500 cents
        await createWheelOfNamesPaidEntryRequest(ctx.user.id, input.quantity, amountPaid);
        return { success: true, amountPaid };
      }),

    // Admin: get pending paid entry requests
    getPendingPaidEntries: adminProcedure.query(async () => {
      return getPendingWheelOfNamesPaidEntries();
    }),

    // Admin: confirm a paid entry (after payment is verified)
    confirmPayment: adminProcedure
      .input(z.object({ entryId: z.number() }))
      .mutation(async ({ input, ctx }) => {
        await confirmWheelOfNamesPaidEntry(input.entryId, ctx.user.id);
        return { success: true };
      }),

    // Admin: remove a name from the wheel
    adminRemoveName: adminProcedure
      .input(z.object({ entryId: z.number() }))
      .mutation(async ({ input, ctx }) => {
        await removeWheelOfNamesEntry(input.entryId);
        return { success: true };
      }),

    // Admin: manually add a name to the wheel
    adminAddName: adminProcedure
      .input(z.object({ name: z.string().min(1).max(128) }))
      .mutation(async ({ input, ctx }) => {
        await addWheelOfNamesEntry(0, input.name, false);
        return { success: true };
      }),

    // Admin: spin the wheel — picks random winner, records spin, clears all entries
    adminSpin: adminProcedure.mutation(async ({ ctx }) => {
      const entries = await getWheelOfNamesEntries();
      if (entries.length === 0) throw new TRPCError({ code: "BAD_REQUEST", message: "No entries on the wheel to spin" });
      const winner = entries[Math.floor(Math.random() * entries.length)];
      const winnerIndex = entries.findIndex(e => e.id === winner.id);
      const today = new Date().toISOString().split('T')[0];
      await createWheelOfNamesSpin(today, winner.userId || null, winner.name);
      await clearWheelOfNamesEntries();
      // Broadcast live spin to all viewers on the promo_wheel room
      try {
        const io = (ctx.req as any).app?.io;
        if (io) {
          const SPIN_DURATION = 9000;
          io.to("promo_wheel").emit("wof:spin_start", {
            winnerIndex,
            names: entries.map(e => e.name),
            duration: SPIN_DURATION,
          });
          // After spin completes, broadcast the result
          setTimeout(() => {
            io.to("promo_wheel").emit("wof:spin_result", { winnerName: winner.name });
          }, SPIN_DURATION + 500);
        }
      } catch {}
      try {
        const { notifyOwner } = await import('./_core/notification');
        await notifyOwner({ title: 'Daily Wheel Spun!', content: `Today's winner is: ${winner.name}` });
      } catch {}
      return { success: true, winner: { name: winner.name, userId: winner.userId } };
    }),

    // Admin: reset the wheel without picking a winner
    adminReset: adminProcedure.mutation(async ({ ctx }) => {
      await clearWheelOfNamesEntries();
      return { success: true };
    }),
  }),

  // -- Daily Prize Wheel ------------------------------------------
  dailyWheel: router({
    // Prize definitions with weighted odds
    // Weights (out of 1000 for fine-grained control)
    // Coupons dominate: promo_10off(450) + promo_20off(350) = 80%
    // try_again: 130 (13%), line_skip: 30 (3%), free_story_post: 20 (2%),
    // free_page_post: 10 (1%), bogo_permanent: 9 (0.9%), unlimited_promo: 1 (0.1%)

    // Get today's spin status for the logged-in user
    getMyStatus: protectedProcedure.query(async ({ ctx }) => {
      const spin = await getUserDailySpin(ctx.user.id);
      const today = getTodayEST();
      return {
        hasSpunToday: spin !== null,
        todayDate: today,
        prize: spin ? { key: spin.prizeKey, label: spin.prizeLabel } : null,
      };
    }),

    // Spin the wheel — picks a weighted random prize, records it, returns prize + segment index
    spin: protectedProcedure.mutation(async ({ ctx }) => {
      const existing = await getUserDailySpin(ctx.user.id);
      if (existing) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "You already spun today! Come back tomorrow." });
      }

      // Prize table — key, label, weight (out of 1000)
      // MUST match client PRIZES array order in WheelOfNames.tsx
      const PRIZES = [
        { key: "free_story_post",   label: "Free Story Post",              weight: 20  },
        { key: "bogo_permanent",    label: "BOGO Permanent Post",          weight: 9   },
        { key: "free_page_post",    label: "Free Page Post",               weight: 10  },
        { key: "line_skip",         label: "Music Review Line Skip",       weight: 30  },
        { key: "promo_20off",       label: "20% Off Promo",                weight: 350 },
        { key: "promo_10off",       label: "10% Off Promo",                weight: 450 },
        { key: "unlimited_promo",   label: "1-Month Unlimited Promo",      weight: 1   },
        { key: "try_again",         label: "Try Again Tomorrow",           weight: 130 },
      ];

      // Weighted random selection
      const totalWeight = PRIZES.reduce((s, p) => s + p.weight, 0);
      let rand = Math.random() * totalWeight;
      let prizeIndex = 0;
      for (let i = 0; i < PRIZES.length; i++) {
        rand -= PRIZES[i].weight;
        if (rand <= 0) { prizeIndex = i; break; }
      }
      const prize = PRIZES[prizeIndex];

      // Record the spin
      // Record the spin
      await recordDailySpin(ctx.user.id, prize.key, prize.label);

      // Grant line skip credit if prize is line_skip
      if (prize.key === 'line_skip') {
        await grantLineSkipCredits(ctx.user.id, 1);
      }

      // Notify owner
      try {
        const { notifyOwner } = await import('./_core/notification');
        await notifyOwner({
          title: 'Daily Wheel Spin',
          content: `${ctx.user.name ?? 'A user'} just spun and won: ${prize.label}`,
        });
      } catch {}

      return {
        prizeIndex,
        prize: { key: prize.key, label: prize.label },
      };
    }),

    // Admin: get all spin records
    adminGetAllSpins: adminProcedure.query(async () => {
      return getAllDailySpins(500);
    }),

    // Admin: get spin history for a specific user
    adminGetUserSpins: adminProcedure
      .input(z.object({ userId: z.number() }))
      .query(async ({ input }) => {
        return getUserSpinHistory(input.userId);
      }),

    // Get user's current line skip credits
    getMyLineSkipCredits: protectedProcedure.query(async ({ ctx }) => {
      return getUserLineSkipCredits(ctx.user.id);
    }),

    // Use one line skip credit on a submission
    useLineSkip: protectedProcedure
      .input(z.object({ submissionId: z.number() }))
      .mutation(async ({ ctx, input }) => {
        const credits = await getUserLineSkipCredits(ctx.user.id);
        if (credits <= 0) {
          throw new TRPCError({ code: 'BAD_REQUEST', message: 'No line skip credits available' });
        }
        const db = await getDb();
        if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
        const [sub] = await db.select().from(reviewSubmissions).where(eq(reviewSubmissions.id, input.submissionId));
        if (!sub) throw new TRPCError({ code: 'NOT_FOUND' });
        if (sub.userId !== ctx.user.id) throw new TRPCError({ code: 'FORBIDDEN' });
        if (sub.skippedLine) throw new TRPCError({ code: 'BAD_REQUEST', message: 'Already skipped' });
        await db.update(reviewSubmissions).set({ skippedLine: true, skipPaymentConfirmed: true }).where(eq(reviewSubmissions.id, input.submissionId));
        await useLineSkipCredit(ctx.user.id);
        return { success: true, creditsRemaining: credits - 1 };
      }),
  }),

  // -- Site Analytics (admin) -----------------------------------
  siteAnalytics: router({
    // Public: record a page view (called from client on each route change)
    trackView: publicProcedure
      .input(z.object({
        path: z.string().max(512),
        sessionId: z.string().max(64),
        referrer: z.string().max(512).optional(),
      }))
      .mutation(async ({ input, ctx }) => {
        const ua = ctx.req.headers["user-agent"] ?? null;
        await trackPageView({
          path: input.path,
          sessionId: input.sessionId,
          userId: ctx.user?.id ?? null,
          referrer: input.referrer ?? null,
          userAgent: typeof ua === "string" ? ua : null,
        });
        return { ok: true };
      }),

    // Public: heartbeat to mark session as active (called every 30s)
    heartbeat: publicProcedure
      .input(z.object({
        path: z.string().max(512),
        sessionId: z.string().max(64),
      }))
      .mutation(async ({ input, ctx }) => {
        await upsertActiveSession({
          sessionId: input.sessionId,
          path: input.path,
          userId: ctx.user?.id ?? null,
        });
        // Prune stale sessions opportunistically
        await pruneStaleActiveSessions(90_000).catch(() => {});
        return { ok: true };
      }),

    // Admin: get full site stats
    getStats: adminProcedure.query(async () => {
      return getSiteStats();
    }),
  }),

  // ── Rewards & Badges ─────────────────────────────────────────
  rewards: router({
    // Public: get all active rewards (for display)
    getAll: publicProcedure.query(async () => {
      return getAllRewards();
    }),

    // Admin: get all users with their reward stats
    adminGetAllUserStats: adminProcedure.query(async () => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      const allUsers = await db.select({
        id: users.id,
        name: users.name,
        artistName: users.artistName,
        role: users.role,
        xp: users.xp,
        level: users.level,
        fanXP: users.fanXP,
        fanLevel: users.fanLevel,
        streak: users.streak,
        createdAt: users.createdAt,
      }).from(users).orderBy(drizzleDesc(users.xp)).limit(500);
      return allUsers;
    }),

    // Public: get level config
    getLevels: publicProcedure.query(async () => {
      return { artistLevels: ARTIST_LEVELS, fanLevels: FAN_LEVELS };
    }),

    // Protected: get own rewards with progress
    myRewards: protectedProcedure.query(async ({ ctx }) => {
      return getRewardsWithProgress(ctx.user.id);
    }),

    // Protected: get own stats (XP, level, streak, etc.)
    myStats: protectedProcedure.query(async ({ ctx }) => {
      return getUserRewardStats(ctx.user.id);
    }),

    // Public: get public rewards for any user
    getPublicForUser: publicProcedure
      .input(z.object({ userId: z.number() }))
      .query(async ({ input }) => {
        return getPublicUserRewards(input.userId);
      }),

    // Public: get badges for any user
    getBadgesForUser: publicProcedure
      .input(z.object({ userId: z.number() }))
      .query(async ({ input }) => {
        return getUserBadges(input.userId);
      }),
    // Public: get XP/level stats for any user (for profile display)
    getStatsByUserId: publicProcedure
      .input(z.object({ userId: z.number() }))
      .query(async ({ input }) => {
        return getUserRewardStats(input.userId);
      }),

    // Protected: claim an unlocked reward
    claim: protectedProcedure
      .input(z.object({ rewardId: z.number() }))
      .mutation(async ({ ctx, input }) => {
        await claimReward(ctx.user.id, input.rewardId);
        return { success: true };
      }),

    // Protected: manually trigger reward check (e.g. after profile update)
    checkUnlocks: protectedProcedure.mutation(async ({ ctx }) => {
      await checkAndUnlockRewards(ctx.user.id);
      return { success: true };
    }),

    // Admin: create a reward
    create: adminProcedure
      .input(z.object({
        name: z.string().min(1).max(128),
        description: z.string().max(1024).optional(),
        type: z.enum(["level", "achievement", "promo", "wars", "review", "supporter", "verified", "rare"]),
        rarity: z.enum(["common", "rare", "epic", "legendary", "hall_of_fame"]),
        requirements: z.record(z.string(), z.unknown()),
        requiresAdminApproval: z.boolean().default(false),
        expiresAt: z.date().optional(),
        badgeIcon: z.string().max(64).optional(),
        badgeColor: z.string().max(32).optional(),
      }))
      .mutation(async ({ input }) => {
        await createReward({
          ...input,
          requirements: input.requirements as Record<string, number>,
        });
        return { success: true };
      }),

    // Admin: update a reward
    update: adminProcedure
      .input(z.object({
        id: z.number(),
        name: z.string().min(1).max(128).optional(),
        description: z.string().max(1024).optional(),
        requirements: z.record(z.string(), z.unknown()).optional(),
        isActive: z.boolean().optional(),
        isPaused: z.boolean().optional(),
        requiresAdminApproval: z.boolean().optional(),
        expiresAt: z.date().nullable().optional(),
        badgeIcon: z.string().max(64).optional(),
        badgeColor: z.string().max(32).optional(),
      }))
      .mutation(async ({ input }) => {
        const { id, ...data } = input;
        await updateReward(id, data as Parameters<typeof updateReward>[1]);
        return { success: true };
      }),

    // Admin: grant reward to user
    adminGrant: adminProcedure
      .input(z.object({
        userId: z.number(),
        rewardId: z.number(),
        notes: z.string().max(512).optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        await adminGrantReward(ctx.user.id, input.userId, input.rewardId, input.notes);
        return { success: true };
      }),

    // Admin: revoke reward from user
    adminRevoke: adminProcedure
      .input(z.object({
        userId: z.number(),
        rewardId: z.number(),
        notes: z.string().max(512).optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        await adminRevokeReward(ctx.user.id, input.userId, input.rewardId, input.notes);
        return { success: true };
      }),

    // Admin: get all user rewards for a user
    adminGetUserRewards: adminProcedure
      .input(z.object({ userId: z.number() }))
      .query(async ({ input }) => {
        return getUserRewards(input.userId);
      }),

    // Admin: override XP for a user
    adminSetXP: adminProcedure
      .input(z.object({
        userId: z.number(),
        xp: z.number().min(0),
        notes: z.string().max(512).optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        await adminSetXP(ctx.user.id, input.userId, input.xp, input.notes);
        return { success: true };
      }),

    // Admin: grant badge to user
    adminGrantBadge: adminProcedure
      .input(z.object({
        userId: z.number(),
        badge: z.string().min(1).max(64),
        label: z.string().max(64).optional(),
        rarity: z.enum(["common", "rare", "epic", "legendary", "hall_of_fame"]),
        badgeIcon: z.string().max(64).optional(),
        badgeColor: z.string().max(32).optional(),
        expiresAt: z.date().optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        await adminGrantBadge(ctx.user.id, input.userId, input);
        return { success: true };
      }),

    // Admin: remove badge
    adminRemoveBadge: adminProcedure
      .input(z.object({ badgeId: z.number() }))
      .mutation(async ({ ctx, input }) => {
        await adminRemoveBadge(ctx.user.id, input.badgeId);
        return { success: true };
      }),

    // Admin: get reward logs
    adminGetLogs: adminProcedure
      .input(z.object({ limit: z.number().min(1).max(500).default(100) }))
      .query(async ({ input }) => {
        return getRewardLogs(input.limit);
      }),

    // Admin: approve a coin purchase
  }),

  // ─── Live Cook Up ─────────────────────────────────────────────
  live: router({

    // List all active live streams
    list: publicProcedure.query(async () => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      const streams = await db.select().from(liveStreams)
        .where(eq(liveStreams.status, "live"))
        .orderBy(drizzleDesc(liveStreams.createdAt))
        .limit(50);
      const userIds = Array.from(new Set(streams.map(s => s.userId)));
      const streamUsers = userIds.length > 0
        ? await db.select({ id: users.id, name: users.name, artistName: users.artistName, avatarUrl: users.avatarUrl }).from(users).where(inArray(users.id, userIds))
        : [];
      const userMap = Object.fromEntries(streamUsers.map(u => [u.id, u]));
      return streams.map(s => ({ ...s, streamer: userMap[s.userId] ?? null }));
    }),

    // Get a single stream by id
    get: publicProcedure
      .input(z.object({ id: z.number() }))
      .query(async ({ input }) => {
        const db = await getDb();
        if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
        const [stream] = await db.select().from(liveStreams).where(eq(liveStreams.id, input.id)).limit(1);
        if (!stream) throw new TRPCError({ code: "NOT_FOUND" });
        const [streamer] = await db.select({ id: users.id, name: users.name, artistName: users.artistName, avatarUrl: users.avatarUrl }).from(users).where(eq(users.id, stream.userId)).limit(1);
        return { ...stream, streamer: streamer ?? null };
      }),

    // Create a new live stream session
    create: protectedProcedure
      .input(z.object({ title: z.string().min(1).max(256), artistName: z.string().max(128).optional() }))
      .mutation(async ({ ctx, input }) => {
        const db = await getDb();
        if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });

        // End any existing live streams for this user
        const existingStreams = await db.select().from(liveStreams)
          .where(and(eq(liveStreams.userId, ctx.user.id), eq(liveStreams.status, "live")));
        for (const s of existingStreams) {
          if (s.ingressId) await deleteIngress(s.ingressId);
        }
        await db.update(liveStreams).set({ status: "ended", endedAt: new Date() })
          .where(and(eq(liveStreams.userId, ctx.user.id), eq(liveStreams.status, "live")));

        const roomName = generateRoomName(ctx.user.id);
        const displayName = ctx.user.artistName || ctx.user.name || `User${ctx.user.id}`;
        const participantIdentity = `ingress-${ctx.user.id}`;

        // ── Create a real LiveKit RTMP_INPUT ingress ────────────────────────────────
        // LiveKit returns the real RTMP URL and stream key — we never build them manually.
        let ingressDetails: { ingressId: string; url: string; streamKey: string };
        try {
          ingressDetails = await createRtmpIngress(roomName, participantIdentity, displayName);
        } catch (ingressErr) {
          console.error('[live.create] IngressClient.createIngress failed:', ingressErr);
          throw new TRPCError({
            code: 'INTERNAL_SERVER_ERROR',
            message: `Failed to create LiveKit ingress: ${(ingressErr as Error).message}`,
          });
        }

        console.log('[live.create] Ingress created successfully:', {
          ingressId: ingressDetails.ingressId,
          url: ingressDetails.url,
          streamKey: ingressDetails.streamKey,
          roomName,
          participantIdentity,
        });

        // Insert stream row — status stays "live" (OBS connects asynchronously)
        const [result] = await db.insert(liveStreams).values({
          userId: ctx.user.id,
          title: input.title,
          artistName: input.artistName?.trim() || null,
          livekitRoomName: roomName,
          ingressId: ingressDetails.ingressId,
          rtmpUrl: ingressDetails.url,        // LiveKit-issued URL (never manually built)
          rtmpKey: ingressDetails.streamKey,  // LiveKit-issued stream key (separate from URL)
        } as any);
        const streamId = (result as any).insertId as number;

        // Generate a streamer token (for browser-based preview / admin monitoring)
        const streamerToken = await generateStreamerToken(roomName, `user-${ctx.user.id}`, displayName);

        // Notify all users about the new Cook Up stream
        try {
          const { notifications, users: usersTable } = await import('../drizzle/schema');
          const { ne } = await import('drizzle-orm');
          const allUsers = await db.select({ id: usersTable.id }).from(usersTable).where(ne(usersTable.id, ctx.user.id));
          if (allUsers.length > 0) {
            await db.insert(notifications).values(
              allUsers.map(u => ({
                userId: u.id,
                type: 'live_cookup',
                title: `\uD83C\uDFA4 ${displayName} is Live`,
                body: `${displayName} just started a Cook Up session: "${input.title}"`,
                link: `/cookup/${streamId}`,
              }))
            );
          }
        } catch (e) { console.error('[live.create] notification error', e); }

        return {
          streamId,
          roomName,
          streamerToken,
          livekitUrl: ENV.livekitUrl,
          // OBS/Streamlabs settings — URL and key are SEPARATE fields
          rtmpUrl: ingressDetails.url,
          rtmpKey: ingressDetails.streamKey,
          ingressId: ingressDetails.ingressId,
        };
      }),

    // Get a viewer token for a stream
    getViewerToken: publicProcedure
      .input(z.object({ streamId: z.number() }))
      .query(async ({ ctx, input }) => {
        const db = await getDb();
        if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
        const [stream] = await db.select().from(liveStreams).where(eq(liveStreams.id, input.streamId)).limit(1);
        if (!stream) throw new TRPCError({ code: "NOT_FOUND" });
        if (stream.status === "ended") throw new TRPCError({ code: "BAD_REQUEST", message: "Stream has ended" });
        const identity = ctx.user ? `user-${ctx.user.id}` : `anon-${Date.now()}`;
        const displayName = ctx.user ? (ctx.user.artistName || ctx.user.name || `User${ctx.user.id}`) : "Viewer";
        const viewerToken = await generateViewerToken(stream.livekitRoomName, identity, displayName);
        return { viewerToken, livekitUrl: ENV.livekitUrl, roomName: stream.livekitRoomName };
      }),

    // End a live stream
    end: protectedProcedure
      .input(z.object({ streamId: z.number() }))
      .mutation(async ({ ctx, input }) => {
        const db = await getDb();
        if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
        const [stream] = await db.select().from(liveStreams).where(eq(liveStreams.id, input.streamId)).limit(1);
        if (!stream) throw new TRPCError({ code: "NOT_FOUND" });
        if (stream.userId !== ctx.user.id && ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN" });
        const now = new Date();
        await db.update(liveStreams).set({ status: "ended", endedAt: now }).where(eq(liveStreams.id, input.streamId));
        await deleteRoom(stream.livekitRoomName).catch((e: unknown) => {
          console.warn('[live.end] Room delete failed (non-fatal; stream is already ended in the database):', e);
        });
        // Always delete the RTMP ingress to free up the LiveKit ingress quota
        if ((stream as any).ingressId) {
          await deleteIngress((stream as any).ingressId).catch((e: unknown) => {
            console.warn('[live.end] Ingress delete failed (non-fatal):', e);
          });
        }

        // ── Auto-archive stream to stream_summaries ──────────────
        try {
          const { streamSummaries, gifts: giftsTable, liveRewards: liveRewardsTable, notifications } = await import('../drizzle/schema');
          const startedAt = stream.createdAt;
          const durationSeconds = Math.floor((now.getTime() - new Date(startedAt).getTime()) / 1000);

          // Aggregate gifts sent during this stream
          const sessionGifts = await db.select().from(giftsTable)
            .where(and(
              eq(giftsTable.toUserId, stream.userId),
              sql`${giftsTable.createdAt} >= ${startedAt}`,
              sql`${giftsTable.createdAt} <= ${now}`,
            ));
          const totalGifts = sessionGifts.length;
          const totalCoinsGifted = sessionGifts.reduce((s: number, g: any) => s + (g.coinCost || 0), 0);

          // Build top gifters list
          const gifterMap: Record<number, { userId: number; name: string; coins: number; giftCount: number }> = {};
          for (const g of sessionGifts) {
            const uid = g.fromUserId;
            if (!gifterMap[uid]) gifterMap[uid] = { userId: uid, name: `User ${uid}`, coins: 0, giftCount: 0 };
            gifterMap[uid].coins += g.coinCost || 0;
            gifterMap[uid].giftCount++;
          }
          // Resolve gifter names
          const gifterIds = Object.keys(gifterMap).map(Number);
          if (gifterIds.length > 0) {
            const gifterUsers = await db.select({ id: users.id, name: users.name, artistName: users.artistName }).from(users).where(inArray(users.id, gifterIds));
            for (const u of gifterUsers) {
              if (gifterMap[u.id]) gifterMap[u.id].name = u.artistName || u.name || `User ${u.id}`;
            }
          }
          const topGifters = Object.values(gifterMap).sort((a, b) => b.coins - a.coins).slice(0, 10);

          // Build gift breakdown
          const giftMap: Record<string, { count: number; coinsTotal: number }> = {};
          for (const g of sessionGifts) {
            const name = String(g.giftTypeId);
            if (!giftMap[name]) giftMap[name] = { count: 0, coinsTotal: 0 };
            giftMap[name].count++;
            giftMap[name].coinsTotal += g.coinCost || 0;
          }
          const giftBreakdown = Object.entries(giftMap).map(([giftName, d]) => ({ giftName, ...d })).sort((a, b) => b.count - a.count);

          // Get creator's current live rewards balance
          const [lrRow] = await db.select().from(liveRewardsTable).where(eq(liveRewardsTable.userId, stream.userId)).limit(1);
          const totalLiveRewards = lrRow?.available ?? 0;

          const avgViewers = stream.peakViewerCount > 0 ? Math.floor(stream.peakViewerCount * 0.6) : 0;

          const [summaryResult] = await db.insert(streamSummaries).values({
            creatorId: stream.userId,
            sessionId: stream.id,
            streamTitle: stream.title || 'Live Stream',
            startedAt,
            endedAt: now,
            durationSeconds,
            totalViews: stream.viewerCount ?? 0,
            peakViewers: stream.peakViewerCount ?? 0,
            avgViewers,
            totalGifts,
            totalCoinsGifted,
            totalLiveRewards,
            totalFireVotes: 0,
            totalLikes: 0,
            newFollowers: 0,
            topGifters: JSON.stringify(topGifters),
            giftBreakdown: JSON.stringify(giftBreakdown),
            likeBreakdown: JSON.stringify([]),
            engagementSummary: JSON.stringify({ totalGifts, totalCoinsGifted, durationSeconds }),
          } as any);
          const summaryId = (summaryResult as any).insertId;

          // Notify the streamer
          await db.insert(notifications).values({
            userId: stream.userId,
            type: 'stream_summary_ready',
            title: '📊 Stream Archived',
            body: `Your stream "${stream.title}" has been saved to your profile. ${totalGifts} gifts received, ${totalCoinsGifted} coins earned.`,
            link: `/profile/${stream.userId}`,
            isRead: false,
          } as any);

          return { success: true, summaryId };
        } catch (archiveErr) {
          console.error('[live.end] Archive failed (non-fatal):', archiveErr);
          return { success: true, summaryId: null };
        }
      }),

    // Update stream title
    updateTitle: protectedProcedure
      .input(z.object({ streamId: z.number(), title: z.string().min(1).max(256) }))
      .mutation(async ({ ctx, input }) => {
        const db = await getDb();
        if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
        const [stream] = await db.select().from(liveStreams).where(eq(liveStreams.id, input.streamId)).limit(1);
        if (!stream) throw new TRPCError({ code: "NOT_FOUND" });
        if (stream.userId !== ctx.user.id && ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN" });
        await db.update(liveStreams).set({ title: input.title }).where(eq(liveStreams.id, input.streamId));
        return { success: true };
      }),

    // Get a fresh streamer token for an existing stream (for reconnect)
    getStreamerToken: protectedProcedure
      .input(z.object({ streamId: z.number() }))
      .query(async ({ ctx, input }) => {
        const db = await getDb();
        if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
        const [stream] = await db.select().from(liveStreams).where(eq(liveStreams.id, input.streamId)).limit(1);
        if (!stream) throw new TRPCError({ code: "NOT_FOUND" });
        if (stream.userId !== ctx.user.id && ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN" });
        const displayName = ctx.user.artistName || ctx.user.name || `User${ctx.user.id}`;
        const streamerToken = await generateStreamerToken(stream.livekitRoomName, `user-${ctx.user.id}`, displayName);
        return {
          streamerToken,
          livekitUrl: ENV.livekitUrl,
          roomName: stream.livekitRoomName,
          // Always return the LiveKit-issued URL and key (never manually built)
          rtmpUrl: stream.rtmpUrl ?? null,
          rtmpKey: stream.rtmpKey ?? null,
          ingressId: (stream as any).ingressId ?? null,
        };
      }),

    // Check the current LiveKit ingress connection status
    ingressStatus: protectedProcedure
      .input(z.object({ streamId: z.number() }))
      .query(async ({ ctx, input }) => {
        const db = await getDb();
        if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
        const [stream] = await db.select().from(liveStreams).where(eq(liveStreams.id, input.streamId)).limit(1);
        if (!stream) throw new TRPCError({ code: "NOT_FOUND" });
        if (stream.userId !== ctx.user.id && ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN" });
        const ingressId = (stream as any).ingressId as string | null;
        if (!ingressId) return { status: 'NO_INGRESS', ingressId: null };
        const status = await getIngressStatus(ingressId);
        return { status, ingressId };
      }),

    // Regenerate stream key — delete old ingress, create a fresh one
    regenerateStreamKey: protectedProcedure
      .input(z.object({ streamId: z.number() }))
      .mutation(async ({ ctx, input }) => {
        const db = await getDb();
        if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
        const [stream] = await db.select().from(liveStreams).where(eq(liveStreams.id, input.streamId)).limit(1);
        if (!stream) throw new TRPCError({ code: "NOT_FOUND" });
        if (stream.userId !== ctx.user.id && ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN" });
        if (stream.status === 'ended') throw new TRPCError({ code: "BAD_REQUEST", message: "Stream has ended" });

        // Delete old ingress if it exists
        const oldIngressId = (stream as any).ingressId as string | null;
        if (oldIngressId) {
          await deleteIngress(oldIngressId);
        }

        const displayName = ctx.user.artistName || ctx.user.name || `User${ctx.user.id}`;
        const participantIdentity = `ingress-${ctx.user.id}`;

        // Create a fresh ingress on the SAME room name so viewers stay connected
        let ingressDetails: { ingressId: string; url: string; streamKey: string };
        try {
          ingressDetails = await createRtmpIngress(stream.livekitRoomName, participantIdentity, displayName);
        } catch (ingressErr) {
          console.error('[live.regenerateStreamKey] createIngress failed:', ingressErr);
          throw new TRPCError({
            code: 'INTERNAL_SERVER_ERROR',
            message: `Failed to regenerate ingress: ${(ingressErr as Error).message}`,
          });
        }

        console.log('[live.regenerateStreamKey] New ingress:', {
          streamId: input.streamId,
          ingressId: ingressDetails.ingressId,
          url: ingressDetails.url,
          streamKey: ingressDetails.streamKey,
          roomName: stream.livekitRoomName,
        });

        await db.update(liveStreams).set({
          ingressId: ingressDetails.ingressId,
          rtmpUrl: ingressDetails.url,
          rtmpKey: ingressDetails.streamKey,
        } as any).where(eq(liveStreams.id, input.streamId));

        return {
          rtmpUrl: ingressDetails.url,
          rtmpKey: ingressDetails.streamKey,
          ingressId: ingressDetails.ingressId,
        };
      }),

    // Get user's own active stream (if any)
    getMyStream: protectedProcedure.query(async ({ ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      const [stream] = await db.select().from(liveStreams)
        .where(and(eq(liveStreams.userId, ctx.user.id), eq(liveStreams.status, "live")))
        .limit(1);
      return stream ?? null;
    }),

    // Get a user's archived stream sessions (public — visible on their profile)
    getArchive: publicProcedure
      .input(z.object({
        userId: z.number().int(),
        limit: z.number().int().min(1).max(50).default(20),
        offset: z.number().int().min(0).default(0),
      }))
      .query(async ({ input }) => {
        const db = await getDb();
        if (!db) return { summaries: [], total: 0 };
        const { streamSummaries } = await import('../drizzle/schema');
        const rows = await db.select().from(streamSummaries)
          .where(eq(streamSummaries.creatorId, input.userId))
          .orderBy(drizzleDesc(streamSummaries.createdAt))
          .limit(input.limit)
          .offset(input.offset);
        return { summaries: rows, total: rows.length };
      }),

  }),

  // ─── Coins ────────────────────────────────────────────────────
  coins: router({

    // Get current user's coin balance
    getBalance: protectedProcedure.query(async ({ ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      const [balance] = await db.select().from(coinBalances).where(eq(coinBalances.userId, ctx.user.id)).limit(1);
      return balance ?? { userId: ctx.user.id, balance: 0, totalEarned: 0, totalSpent: 0 };
    }),

    // Request a coin purchase (admin approves manually)
    requestPurchase: protectedProcedure
      .input(z.object({
        coins: z.number().min(1),
        amountCents: z.number().min(1),
        paymentMethod: z.string().optional(),
        paymentNote: z.string().max(256).optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        const db = await getDb();
        if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
        await db.insert(coinPurchases).values({
          userId: ctx.user.id,
          coins: input.coins,
          amountCents: input.amountCents,
          paymentMethod: input.paymentMethod,
          paymentNote: input.paymentNote,
          status: "pending",
        });
        try {
          const { notifications } = await import("../drizzle/schema");
          const admins = await db.select({ id: users.id }).from(users).where(eq(users.role, "admin"));
          const requesterName = ctx.user.artistName || ctx.user.name || `User${ctx.user.id}`;
          for (const admin of admins) {
            await db.insert(notifications).values({
              userId: admin.id,
              type: "admin_coin_purchase",
              title: "New coin purchase request",
              body: `${requesterName} requested ${input.coins.toLocaleString()} coins ($${(input.amountCents / 100).toFixed(2)}).`,
              link: "/admin",
            });
          }
        } catch {}
        return { success: true };
      }),

    // Get gift types
    getGiftTypes: publicProcedure.query(async () => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      return db.select().from(giftTypes).where(eq(giftTypes.isActive, true)).orderBy(giftTypes.sortOrder);
    }),

  }),

  // ─── Gifts ────────────────────────────────────────────────────
  gifts: router({

    // Send a gift to a streamer
    send: protectedProcedure
      .input(z.object({
        streamId: z.number(),
        giftTypeId: z.number(),
        quantity: z.number().int().min(1).max(100).default(1),
      }))
      .mutation(async ({ ctx, input }) => {
        const db = await getDb();
        if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
        const [stream] = await db.select().from(liveStreams).where(eq(liveStreams.id, input.streamId)).limit(1);
        if (!stream || stream.status === "ended") throw new TRPCError({ code: "BAD_REQUEST", message: "Stream not active" });
        const [giftType] = await db.select().from(giftTypes).where(eq(giftTypes.id, input.giftTypeId)).limit(1);
        if (!giftType || !giftType.isActive) throw new TRPCError({ code: "NOT_FOUND", message: "Gift type not found" });
        // Prevent self-gifting
        if (stream.userId === ctx.user.id) throw new TRPCError({ code: "BAD_REQUEST", message: "Cannot gift yourself" });
        const totalCost = giftType.coinCost * input.quantity;
        // Check and deduct coins
        const [balance] = await db.select().from(coinBalances).where(eq(coinBalances.userId, ctx.user.id)).limit(1);
        const currentBalance = balance?.balance ?? 0;
        if (currentBalance < totalCost) throw new TRPCError({ code: "BAD_REQUEST", message: "Insufficient coins" });
        // Get economy config for split
        const [cfg] = await db.select().from(economyConfig).limit(1);
        const creatorPct = cfg?.creatorSplitPct ?? 70;
        // Deduct from sender
        const newSenderBalance = currentBalance - totalCost;
        if (balance) {
          await db.update(coinBalances).set({
            balance: newSenderBalance,
            totalSpent: (balance.totalSpent ?? 0) + totalCost,
          }).where(eq(coinBalances.userId, ctx.user.id));
        }
        // Log sender wallet transaction
        await db.insert(walletTransactions).values({
          userId: ctx.user.id,
          currency: "coins",
          type: "gift_sent",
          amount: -totalCost,
          balanceAfter: newSenderBalance,
          note: `Sent ${input.quantity}x ${giftType.name} to stream ${input.streamId}`,
        });
        // Credit Live Rewards to creator (NOT coinBalances)
        const creatorRewardCents = Math.floor(giftType.usdValueCents * input.quantity * creatorPct / 100);
        const [creatorReward] = await db.select().from(liveRewards).where(eq(liveRewards.userId, stream.userId)).limit(1);
        if (creatorReward) {
          const newAvailable = (creatorReward.available ?? 0) + creatorRewardCents;
          await db.update(liveRewards).set({
            available: newAvailable,
            lifetimeEarned: (creatorReward.lifetimeEarned ?? 0) + creatorRewardCents,
          }).where(eq(liveRewards.userId, stream.userId));
          await db.insert(walletTransactions).values({
            userId: stream.userId,
            currency: "live_rewards",
            type: "gift_received",
            amount: creatorRewardCents,
            balanceAfter: newAvailable,
            note: `${input.quantity}x ${giftType.name} from viewer`,
          });
        } else {
          await db.insert(liveRewards).values({ userId: stream.userId, available: creatorRewardCents, lifetimeEarned: creatorRewardCents });
          await db.insert(walletTransactions).values({
            userId: stream.userId,
            currency: "live_rewards",
            type: "gift_received",
            amount: creatorRewardCents,
            balanceAfter: creatorRewardCents,
            note: `${input.quantity}x ${giftType.name} from viewer`,
          });
        }
        const senderDisplayName = ctx.user.artistName || ctx.user.name || `User${ctx.user.id}`;
        // Record the gift
        const [insertedGift] = await db.insert(gifts).values({
          liveStreamId: input.streamId,
          fromUserId: ctx.user.id,
          toUserId: stream.userId,
          giftTypeId: input.giftTypeId,
          coinCost: totalCost,
          usdValueCents: giftType.usdValueCents * input.quantity,
        });
        try {
          const { notifications: notifTable } = await import('../drizzle/schema');
          await db.insert(notifTable).values({
            userId: stream.userId,
            type: 'live_reward',
            title: `${senderDisplayName} sent you a gift`,
            body: `${input.quantity}x ${giftType.name} added $${(creatorRewardCents / 100).toFixed(2)} to your Live Rewards.`,
            link: `/live/${input.streamId}`,
          });
        } catch {}
        // Update stream totals
        await db.update(liveStreams).set({
          totalGiftCoins: (stream.totalGiftCoins ?? 0) + totalCost,
          totalGiftUsd: (stream.totalGiftUsd ?? 0) + (giftType.usdValueCents * input.quantity),
        }).where(eq(liveStreams.id, input.streamId));
        // Fraud check: rapid gifting detection
        const oneMinuteAgo = new Date(Date.now() - 60_000);
        const recentGifts = await db.select().from(gifts)
          .where(and(eq(gifts.fromUserId, ctx.user.id), eq(gifts.liveStreamId, input.streamId)))
          .orderBy(drizzleDesc(gifts.createdAt)).limit(20);
        const rapidCount = recentGifts.filter(g => new Date(g.createdAt) > oneMinuteAgo).length;
        if (rapidCount >= (cfg?.fraudRapidGiftThreshold ?? 10)) {
          await db.insert(fraudLogs).values({
            userId: ctx.user.id,
            type: "rapid_gifting",
            riskScore: "high",
            details: JSON.stringify({ streamId: input.streamId, giftsInLastMinute: rapidCount }),
          });
          await db.insert(notifications).values({
            userId: ctx.user.id,
            type: "fraud_hold",
            title: "Gift activity needs review",
            body: "Your recent gifting activity was flagged for review. Your account remains protected while the team checks the activity.",
            metadata: JSON.stringify({ streamId: input.streamId, giftsInLastMinute: rapidCount, riskScore: "high" }),
            link: "/wallet",
          });
        }
        // Emit gift event via socket
        const senderName = ctx.user.artistName || ctx.user.name || `User${ctx.user.id}`;
        ctx.io?.to(`live:${input.streamId}`).emit("live:gift", {
          giftType: { name: giftType.name, emoji: giftType.emoji, coinCost: giftType.coinCost, rarity: giftType.rarity, animationType: giftType.animationType },
          from: senderName,
          fromUserId: ctx.user.id,
          quantity: input.quantity,
          creatorRewardCents,
          streamId: input.streamId,
        });
        return { success: true, newBalance: newSenderBalance, creatorRewardCents };
      }),

    // Get gifts for a stream
    getForStream: publicProcedure
      .input(z.object({ streamId: z.number() }))
      .query(async ({ input }) => {
        const db = await getDb();
        if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
        const rows = await db.select().from(gifts)
          .where(eq(gifts.liveStreamId, input.streamId))
          .orderBy(drizzleDesc(gifts.createdAt))
          .limit(100);
        const userIdSet = new Set<number>();
        const giftTypeIdSet = new Set<number>();
        rows.forEach(g => { userIdSet.add(g.fromUserId); giftTypeIdSet.add(g.giftTypeId); });
        const userIds: number[] = [];
        userIdSet.forEach(id => userIds.push(id));
        const giftTypeIds: number[] = [];
        giftTypeIdSet.forEach(id => giftTypeIds.push(id));
        const [giftUsers, types] = await Promise.all([
          userIds.length > 0 ? db.select({ id: users.id, name: users.name, artistName: users.artistName }).from(users).where(inArray(users.id, userIds)) : Promise.resolve([]),
          giftTypeIds.length > 0 ? db.select().from(giftTypes).where(inArray(giftTypes.id, giftTypeIds)) : Promise.resolve([]),
        ]);
        const userMap = Object.fromEntries(giftUsers.map(u => [u.id, u]));
        const typeMap = Object.fromEntries(types.map(t => [t.id, t]));
        return rows.map(g => ({ ...g, from: userMap[g.fromUserId] ?? null, giftType: typeMap[g.giftTypeId] ?? null }));
        }),

    // Tip an artist on Music Review (coins → creator Live Rewards)
    tipArtist: protectedProcedure
      .input(z.object({
        toUserId: z.number().int(),
        coins: z.number().int().min(1).max(10000),
        sessionId: z.number().int().optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        const db = await getDb();
        if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
        if (input.toUserId === ctx.user.id) throw new TRPCError({ code: 'BAD_REQUEST', message: 'Cannot tip yourself' });
        // Check sender balance
        const [balance] = await db.select().from(coinBalances).where(eq(coinBalances.userId, ctx.user.id)).limit(1);
        const currentBalance = balance?.balance ?? 0;
        if (currentBalance < input.coins) throw new TRPCError({ code: 'BAD_REQUEST', message: 'Insufficient coins' });
        // Get economy config for split
        const [cfg] = await db.select().from(economyConfig).limit(1);
        const creatorPct = cfg?.creatorSplitPct ?? 70;
        // Deduct coins from sender
        const newSenderBalance = currentBalance - input.coins;
        if (balance) {
          await db.update(coinBalances).set({
            balance: newSenderBalance,
            totalSpent: (balance.totalSpent ?? 0) + input.coins,
          }).where(eq(coinBalances.userId, ctx.user.id));
        }
        await db.insert(walletTransactions).values({
          userId: ctx.user.id,
          currency: 'coins',
          type: 'gift_sent',
          amount: -input.coins,
          balanceAfter: newSenderBalance,
          note: `Tipped ${input.coins} coins to user ${input.toUserId}`,
        });
        // Credit Live Rewards to artist (1 coin = 0.7 cents, apply creator split)
        const tipValueCents = Math.floor(input.coins * 0.7);
        const creatorRewardCents = Math.floor(tipValueCents * creatorPct / 100);
        const [creatorReward] = await db.select().from(liveRewards).where(eq(liveRewards.userId, input.toUserId)).limit(1);
        if (creatorReward) {
          const newAvailable = (creatorReward.available ?? 0) + creatorRewardCents;
          await db.update(liveRewards).set({
            available: newAvailable,
            lifetimeEarned: (creatorReward.lifetimeEarned ?? 0) + creatorRewardCents,
          }).where(eq(liveRewards.userId, input.toUserId));
          await db.insert(walletTransactions).values({
            userId: input.toUserId,
            currency: 'live_rewards',
            type: 'gift_received',
            amount: creatorRewardCents,
            balanceAfter: newAvailable,
            note: `Tip from viewer (${input.coins} coins)`,
          });
        } else {
          await db.insert(liveRewards).values({ userId: input.toUserId, available: creatorRewardCents, lifetimeEarned: creatorRewardCents });
          await db.insert(walletTransactions).values({
            userId: input.toUserId,
            currency: 'live_rewards',
            type: 'gift_received',
            amount: creatorRewardCents,
            balanceAfter: creatorRewardCents,
            note: `Tip from viewer (${input.coins} coins)`,
          });
        }
        // Notify the artist
        try {
          const { notifications: notifTable } = await import('../drizzle/schema');
          await db.insert(notifTable).values({
            userId: input.toUserId,
            type: 'live_reward',
            title: '💰 You received a tip!',
            body: `${ctx.user.artistName || ctx.user.name} tipped you ${input.coins} coins (+$${(creatorRewardCents / 100).toFixed(2)} Live Rewards)`,
            metadata: JSON.stringify({ coins: input.coins, rewardCents: creatorRewardCents, sessionId: input.sessionId ?? null, senderUserId: ctx.user.id }),
            link: '/wallet',
          });
        } catch {}
        return { success: true, newBalance: newSenderBalance, creatorRewardCents };
      }),
    }),

  // ─── Cashout Requests ───────────────────────────────────────
  cashout: router({
    // User submits a cashout request
    request: protectedProcedure
      .input(z.object({
        coins: z.number().int().min(100),
        paymentMethod: z.enum(["cashapp", "paypal", "venmo", "zelle"]),
        paymentHandle: z.string().min(2).max(128),
      }))
      .mutation(async ({ ctx, input }) => {
        const db = await getDb();
        if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
        const { cashoutRequests, coinBalances } = await import("../drizzle/schema");
        // Check balance
        const [bal] = await db.select().from(coinBalances).where(eq(coinBalances.userId, ctx.user.id));
        if (!bal || bal.balance < input.coins) throw new TRPCError({ code: "BAD_REQUEST", message: "Insufficient coin balance" });
        // Check no pending request
        const [pending] = await db.select().from(cashoutRequests).where(and(eq(cashoutRequests.userId, ctx.user.id), eq(cashoutRequests.status, "pending")));
        if (pending) throw new TRPCError({ code: "BAD_REQUEST", message: "You already have a pending cashout request" });
        // Cashout rate: 100 coins = $0.70 (platform retains 30%)
        const usdEstimate = Math.floor((input.coins * 0.7) / 100);
        await db.insert(cashoutRequests).values({
          userId: ctx.user.id,
          coins: input.coins,
          usdEstimate: usdEstimate * 100,
          paymentMethod: input.paymentMethod,
          paymentHandle: input.paymentHandle,
          status: "pending",
        });
        // Notify admin
        const { notifications } = await import("../drizzle/schema");
        const allAdmins = await db.select({ id: users.id }).from(users).where(eq(users.role, "admin"));
        for (const admin of allAdmins) {
          await db.insert(notifications).values({
            userId: admin.id,
            type: "admin_cashout_request",
            title: "New Cashout Request",
            body: `${ctx.user.name || ctx.user.artistName || "A user"} requested to cash out ${input.coins} coins ($${usdEstimate})`,
            link: "/admin",
          });
        }
        return { success: true };
      }),

    // Get user's own cashout history
    getMyRequests: protectedProcedure.query(async ({ ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      const { cashoutRequests } = await import("../drizzle/schema");
      return db.select().from(cashoutRequests).where(eq(cashoutRequests.userId, ctx.user.id)).orderBy(desc(cashoutRequests.createdAt));
    }),
    // Admin: get all pending cashout requests
    adminGetAll: adminProcedure
      .input(z.object({ status: z.enum(['pending', 'approved', 'rejected', 'all']).default('pending') }).optional())
      .query(async ({ input }) => {
        const db = await getDb();
        if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
        const { cashoutRequests } = await import('../drizzle/schema');
        const status = input?.status ?? 'pending';
        const query = db.select({
          id: cashoutRequests.id,
          userId: cashoutRequests.userId,
          coins: cashoutRequests.coins,
          paymentMethod: cashoutRequests.paymentMethod,
          paymentHandle: cashoutRequests.paymentHandle,
          status: cashoutRequests.status,
          adminNote: cashoutRequests.adminNote,
          createdAt: cashoutRequests.createdAt,
          userName: users.name,
          artistName: users.artistName,
        }).from(cashoutRequests)
          .leftJoin(users, eq(cashoutRequests.userId, users.id))
          .orderBy(desc(cashoutRequests.createdAt));
        if (status !== 'all') {
          return (await query).filter(r => r.status === status);
        }
        return query;
      }),
    // Admin: approve or reject a cashout request
    adminResolve: adminProcedure
      .input(z.object({
        id: z.number().int(),
        action: z.enum(['approved', 'denied']),
        adminNote: z.string().max(512).optional(),
      }))
      .mutation(async ({ input }) => {
        const db = await getDb();
        if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
        const { cashoutRequests, coinBalances, notifications } = await import('../drizzle/schema');
        const [req] = await db.select().from(cashoutRequests).where(eq(cashoutRequests.id, input.id)).limit(1);
        if (!req) throw new TRPCError({ code: 'NOT_FOUND' });
        if (req.status !== 'pending') throw new TRPCError({ code: 'BAD_REQUEST', message: 'Request already resolved' });
        // Deduct coins if approved
        if (input.action === 'approved') {
          const [bal] = await db.select().from(coinBalances).where(eq(coinBalances.userId, req.userId)).limit(1);
          const current = bal?.balance ?? 0;
          if (current < req.coins) throw new TRPCError({ code: 'BAD_REQUEST', message: 'User has insufficient coins' });
          await db.update(coinBalances).set({ balance: current - req.coins }).where(eq(coinBalances.userId, req.userId));
        }
        await db.update(cashoutRequests).set({ status: input.action, adminNote: input.adminNote ?? null }).where(eq(cashoutRequests.id, input.id));
        // Notify user of decision
        const msg = input.action === 'approved'
          ? `Your cashout of ${req.coins} coins has been approved! Payment sent to ${req.paymentMethod}: ${req.paymentHandle}`
          : `Your cashout request for ${req.coins} coins was denied. ${input.adminNote ?? ''}`;
        await db.insert(notifications).values({
          userId: req.userId,
          type: 'cashout_resolved',
          title: input.action === 'approved' ? '\u2705 Cashout Approved' : '\u274C Cashout Denied',
          body: msg,
          link: '/cashout',
        });
        return { success: true };
      }),
  }),

  // ─── Site Announcements ─────────────────────────────────────
  announcements: router({
    getActive: publicProcedure.query(async () => parseSiteAnnouncement(await getSetting(SITE_ANNOUNCEMENT_SETTING))),

    publish: adminProcedure
      .input(siteAnnouncementInput)
      .mutation(async ({ input }) => {
        const actionUrl = input.actionUrl?.trim() || null;
        if (actionUrl && !isSafeSiteAnnouncementUrl(actionUrl)) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Use a site path beginning with / or a full http(s) link." });
        }
        const announcement: SiteAnnouncement = {
          title: input.title.trim(),
          message: input.message.trim(),
          actionLabel: actionUrl ? (input.actionLabel?.trim() || "Open") : null,
          actionUrl,
          publishedAt: Date.now(),
        };
        await setSetting(SITE_ANNOUNCEMENT_SETTING, JSON.stringify(announcement));
        broadcastSiteAnnouncement(announcement);
        return announcement;
      }),

    clear: adminProcedure.mutation(async () => {
      await setSetting(SITE_ANNOUNCEMENT_SETTING, "");
      broadcastSiteAnnouncement(null);
      return { cleared: true };
    }),
  }),

  // ─── Notifications ──────────────────────────────────────────
  notifications: router({
    getMyNotifications: protectedProcedure
      .input(z.object({ limit: z.number().int().min(1).max(200).default(20) }).optional())
      .query(async ({ ctx, input }) => {
        const db = await getDb();
        if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
        const { notifications } = await import("../drizzle/schema");
        const limit = input?.limit ?? 20;
        const rows = await db.select().from(notifications)
          .where(eq(notifications.userId, ctx.user.id))
          .orderBy(desc(notifications.createdAt))
          .limit(limit);
        const unreadCount = rows.filter(n => !n.isRead).length;
        return { notifications: rows, unreadCount };
      }),

    getAll: protectedProcedure
      .input(z.object({
        page: z.number().int().min(1).default(1),
        limit: z.number().int().min(1).max(100).default(50),
        search: z.string().max(128).default(""),
        type: z.string().max(64).default("all"),
        read: z.enum(["all", "read", "unread"]).default("all"),
      }))
      .query(async ({ ctx, input }) => {
        const db = await getDb();
        if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
        const { notifications } = await import("../drizzle/schema");
        const filters = [eq(notifications.userId, ctx.user.id)];
        if (input.type !== "all") filters.push(eq(notifications.type, input.type));
        if (input.read !== "all") filters.push(eq(notifications.isRead, input.read === "read"));
        if (input.search.trim()) {
          const pattern = `%${input.search.trim()}%`;
          filters.push(sql`(${notifications.title} LIKE ${pattern} OR ${notifications.body} LIKE ${pattern} OR ${notifications.type} LIKE ${pattern})`);
        }
        const where = and(...filters);
        const rows = await db.select().from(notifications)
          .where(where)
          .orderBy(desc(notifications.createdAt))
          .limit(input.limit)
          .offset((input.page - 1) * input.limit);
        const unreadRows = await db.select({ id: notifications.id }).from(notifications)
          .where(and(eq(notifications.userId, ctx.user.id), eq(notifications.isRead, false)));
        return { notifications: rows, unreadCount: unreadRows.length, page: input.page, limit: input.limit, hasMore: rows.length === input.limit };
      }),

    markRead: protectedProcedure
      .input(z.object({ id: z.number().int() }))
      .mutation(async ({ ctx, input }) => {
        const db = await getDb();
        if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
        const { notifications } = await import("../drizzle/schema");
        await db.update(notifications).set({ isRead: true }).where(and(eq(notifications.id, input.id), eq(notifications.userId, ctx.user.id)));
        return { success: true };
      }),

    markAllRead: protectedProcedure.mutation(async ({ ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      const { notifications } = await import("../drizzle/schema");
      await db.update(notifications).set({ isRead: true }).where(eq(notifications.userId, ctx.user.id));
      return { success: true };
    }),

    delete: protectedProcedure
      .input(z.object({ id: z.number().int() }))
      .mutation(async ({ ctx, input }) => {
        const db = await getDb();
        if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
        const { notifications } = await import("../drizzle/schema");
        await db.delete(notifications).where(and(eq(notifications.id, input.id), eq(notifications.userId, ctx.user.id)));
        return { success: true };
      }),

    deleteAll: protectedProcedure.mutation(async ({ ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      const { notifications } = await import("../drizzle/schema");
      await db.delete(notifications).where(eq(notifications.userId, ctx.user.id));
      return { success: true };
    }),

    adminGetLogs: adminProcedure
      .input(z.object({
        page: z.number().int().min(1).default(1),
        limit: z.number().int().min(1).max(100).default(50),
        search: z.string().max(128).default(""),
        type: z.string().max(64).default("all"),
        read: z.enum(["all", "read", "unread"]).default("all"),
      }))
      .query(async ({ input }) => {
        const db = await getDb();
        if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
        const { notifications, users: usersTable } = await import("../drizzle/schema");
        const filters = [];
        if (input.type !== "all") filters.push(eq(notifications.type, input.type));
        if (input.read !== "all") filters.push(eq(notifications.isRead, input.read === "read"));
        if (input.search.trim()) {
          const pattern = `%${input.search.trim()}%`;
          filters.push(sql`(${notifications.title} LIKE ${pattern} OR ${notifications.body} LIKE ${pattern} OR ${notifications.type} LIKE ${pattern} OR ${usersTable.name} LIKE ${pattern} OR ${usersTable.artistName} LIKE ${pattern} OR ${usersTable.email} LIKE ${pattern})`);
        }
        const where = filters.length > 0 ? and(...filters) : undefined;
        const rows = await db.select({
          notification: notifications,
          user: { id: usersTable.id, name: usersTable.name, artistName: usersTable.artistName, email: usersTable.email },
        }).from(notifications)
          .leftJoin(usersTable, eq(notifications.userId, usersTable.id))
          .where(where)
          .orderBy(desc(notifications.createdAt))
          .limit(input.limit)
          .offset((input.page - 1) * input.limit);
        return { rows, page: input.page, limit: input.limit, hasMore: rows.length === input.limit };
      }),
  }),

  // ─── Fire or Trash Swipe Game ────────────────────────────────
  fireTrash: router({
    // Get a batch of unvoted submissions for the current user
    getQueue: protectedProcedure
      .input(z.object({ limit: z.number().int().min(1).max(20).default(10) }).optional())
      .query(async ({ ctx, input }) => {
        const db = await getDb();
        if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
        const { fireTrashVotes } = await import("../drizzle/schema");
        const limit = input?.limit ?? 10;
        // Get IDs already voted on by this user
        const voted = await db.select({ submissionId: fireTrashVotes.submissionId })
          .from(fireTrashVotes).where(eq(fireTrashVotes.userId, ctx.user.id));
        const votedIds = voted.map(v => v.submissionId);
        // Get reviewed submissions not yet voted on
        const query = db.select({
          id: reviewSubmissions.id,
          artistName: reviewSubmissions.artistName,
          songTitle: reviewSubmissions.songTitle,
          youtubeUrl: reviewSubmissions.youtubeUrl,
          fileUrl: reviewSubmissions.fileUrl,
          fireCount: reviewSubmissions.fireCount,
          trashCount: reviewSubmissions.trashCount,
        }).from(reviewSubmissions)
          .where(and(
            eq(reviewSubmissions.status, "reviewed"),
            votedIds.length > 0 ? sql`${reviewSubmissions.id} NOT IN (${sql.join(votedIds.map(id => sql`${id}`), sql`, `)})` : sql`1=1`
          ))
          .orderBy(sql`RAND()`)
          .limit(limit);
        return query;
      }),

    // Cast a fire or trash vote
    vote: protectedProcedure
      .input(z.object({
        submissionId: z.number().int(),
        vote: z.enum(["fire", "trash"]),
      }))
      .mutation(async ({ ctx, input }) => {
        const db = await getDb();
        if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
        const { fireTrashVotes } = await import("../drizzle/schema");
        // Check not already voted
        const [existing] = await db.select().from(fireTrashVotes)
          .where(and(eq(fireTrashVotes.userId, ctx.user.id), eq(fireTrashVotes.submissionId, input.submissionId)));
        if (existing) throw new TRPCError({ code: "BAD_REQUEST", message: "Already voted" });
        await db.insert(fireTrashVotes).values({
          userId: ctx.user.id,
          submissionId: input.submissionId,
          vote: input.vote,
        });
        // Update fire/trash count on submission
        if (input.vote === "fire") {
          await db.update(reviewSubmissions).set({ fireCount: sql`${reviewSubmissions.fireCount} + 1` }).where(eq(reviewSubmissions.id, input.submissionId));
        } else {
          await db.update(reviewSubmissions).set({ trashCount: sql`${reviewSubmissions.trashCount} + 1` }).where(eq(reviewSubmissions.id, input.submissionId));
        }
        // Award XP for voting
        await awardXP(ctx.user.id, "vote_cast");
        return { success: true };
      }),

    // Get leaderboard: most fire submissions
    getLeaderboard: publicProcedure
      .input(z.object({ limit: z.number().int().min(1).max(50).default(20) }).optional())
      .query(async () => {
        const db = await getDb();
        if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
        return db.select({
          id: reviewSubmissions.id,
          artistName: reviewSubmissions.artistName,
          songTitle: reviewSubmissions.songTitle,
          fireCount: reviewSubmissions.fireCount,
          trashCount: reviewSubmissions.trashCount,
          userId: reviewSubmissions.userId,
        }).from(reviewSubmissions)
          .where(eq(reviewSubmissions.status, "reviewed"))
          .orderBy(desc(reviewSubmissions.fireCount))
          .limit(20);
      }),

     // Get current user's vote history + stats
    getMyStats: protectedProcedure.query(async ({ ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      const { fireTrashVotes } = await import("../drizzle/schema");
      const votes = await db.select().from(fireTrashVotes).where(eq(fireTrashVotes.userId, ctx.user.id));
      const fireVotes = votes.filter(v => v.vote === "fire").length;
      const trashVotes = votes.filter(v => v.vote === "trash").length;
      return { totalVotes: votes.length, fireVotes, trashVotes, votes };
    }),
  }),

  // ─── Economy ────────────────────────────────────────────────
  economy: router({

    // Get current user's Fire Vote balance
    getFireVoteBalance: protectedProcedure.query(async ({ ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      const [fv] = await db.select().from(fireVoteBalances).where(eq(fireVoteBalances.userId, ctx.user.id)).limit(1);
      return fv ?? { userId: ctx.user.id, balance: 0, lifetimeEarned: 0, lifetimeConverted: 0 };
    }),

    // Convert Fire Votes to Coins
    convertFireVotes: protectedProcedure
      .input(z.object({ batches: z.number().int().min(1).max(50) }))
      .mutation(async ({ ctx, input }) => {
        const db = await getDb();
        if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
        const [cfg] = await db.select().from(economyConfig).limit(1);
        if (!cfg?.fireVoteConversionEnabled) throw new TRPCError({ code: 'BAD_REQUEST', message: 'Fire Vote conversion is currently disabled' });
        const fvNeeded = (cfg.fireVotesPerConversion ?? 50) * input.batches;
        const coinsToAward = (cfg.coinsPerConversion ?? 10) * input.batches;
        // Check daily cap
        const todayStart = new Date(); todayStart.setHours(0, 0, 0, 0);
        const todayConversions = await db.select().from(fireVoteConversions)
          .where(and(eq(fireVoteConversions.userId, ctx.user.id)));
        const todayCoins = todayConversions
          .filter(c => new Date(c.createdAt) >= todayStart)
          .reduce((s, c) => s + c.coinsAwarded, 0);
        if (todayCoins + coinsToAward > (cfg.fvDailyCoinCap ?? 100))
          throw new TRPCError({ code: 'BAD_REQUEST', message: `Daily conversion cap is ${cfg.fvDailyCoinCap} coins` });
        // Check FV balance
        const [fvBal] = await db.select().from(fireVoteBalances).where(eq(fireVoteBalances.userId, ctx.user.id)).limit(1);
        const currentFV = fvBal?.balance ?? 0;
        if (currentFV < fvNeeded) throw new TRPCError({ code: 'BAD_REQUEST', message: `Need ${fvNeeded} Fire Votes, you have ${currentFV}` });
        // Deduct FV
        const newFV = currentFV - fvNeeded;
        if (fvBal) {
          await db.update(fireVoteBalances).set({ balance: newFV, lifetimeConverted: (fvBal.lifetimeConverted ?? 0) + fvNeeded }).where(eq(fireVoteBalances.userId, ctx.user.id));
        }
        // Credit coins
        const [coinBal] = await db.select().from(coinBalances).where(eq(coinBalances.userId, ctx.user.id)).limit(1);
        const currentCoins = coinBal?.balance ?? 0;
        const newCoins = currentCoins + coinsToAward;
        if (coinBal) {
          await db.update(coinBalances).set({ balance: newCoins }).where(eq(coinBalances.userId, ctx.user.id));
        } else {
          await db.insert(coinBalances).values({ userId: ctx.user.id, balance: newCoins });
        }
        // Log conversion
        await db.insert(fireVoteConversions).values({ userId: ctx.user.id, fireVotesBurned: fvNeeded, coinsAwarded: coinsToAward });
        await db.insert(walletTransactions).values([
          { userId: ctx.user.id, currency: 'fire_votes', type: 'conversion', amount: -fvNeeded, balanceAfter: newFV, note: `Converted to ${coinsToAward} coins` },
          { userId: ctx.user.id, currency: 'coins', type: 'conversion', amount: coinsToAward, balanceAfter: newCoins, note: `From ${fvNeeded} Fire Votes` },
        ]);
        return { success: true, coinsAwarded: coinsToAward, newFVBalance: newFV, newCoinBalance: newCoins };
      }),

    // Get creator's Live Rewards wallet
    getCreatorWallet: protectedProcedure.query(async ({ ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      const [wallet] = await db.select().from(liveRewards).where(eq(liveRewards.userId, ctx.user.id)).limit(1);
      return wallet ?? { userId: ctx.user.id, available: 0, pending: 0, lifetimeEarned: 0, lifetimeWithdrawn: 0, isFrozen: false };
    }),

    // Get wallet transaction history
    getWalletHistory: protectedProcedure
      .input(z.object({ currency: z.enum(['coins', 'fire_votes', 'live_rewards']).optional(), limit: z.number().int().min(1).max(100).default(50) }))
      .query(async ({ ctx, input }) => {
        const db = await getDb();
        if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
        const conditions = [eq(walletTransactions.userId, ctx.user.id)];
        if (input.currency) conditions.push(eq(walletTransactions.currency, input.currency));
        return db.select().from(walletTransactions).where(and(...conditions)).orderBy(drizzleDesc(walletTransactions.createdAt)).limit(input.limit);
      }),

    // Request a creator cashout (Live Rewards)
    requestCreatorCashout: protectedProcedure
      .input(z.object({
        amountCents: z.number().int().min(500),
        paymentMethod: z.enum(['cashapp', 'paypal', 'applepay']),
        paymentHandle: z.string().min(1).max(128),
      }))
      .mutation(async ({ ctx, input }) => {
        const db = await getDb();
        if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
        const [wallet] = await db.select().from(liveRewards).where(eq(liveRewards.userId, ctx.user.id)).limit(1);
        if (!wallet || wallet.available < input.amountCents)
          throw new TRPCError({ code: 'BAD_REQUEST', message: 'Insufficient Live Rewards balance' });
        if (wallet.isFrozen)
          throw new TRPCError({ code: 'FORBIDDEN', message: 'Your wallet is frozen — contact support' });
        // Hold the amount as pending
        await db.update(liveRewards).set({
          available: wallet.available - input.amountCents,
          pending: (wallet.pending ?? 0) + input.amountCents,
        }).where(eq(liveRewards.userId, ctx.user.id));
        await db.insert(creatorCashouts).values({
          userId: ctx.user.id,
          amountCents: input.amountCents,
          paymentMethod: input.paymentMethod,
          paymentHandle: input.paymentHandle,
          status: 'pending',
        });
        return { success: true };
      }),

    // Get creator cashout history
    getCreatorCashoutHistory: protectedProcedure.query(async ({ ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      return db.select().from(creatorCashouts).where(eq(creatorCashouts.userId, ctx.user.id)).orderBy(drizzleDesc(creatorCashouts.createdAt)).limit(50);
    }),

    // Get coin packages
    getCoinPackages: publicProcedure.query(async () => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      return db.select().from(coinPackages).where(eq(coinPackages.isActive, true)).orderBy(coinPackages.sortOrder);
    }),

    // Get economy config (public rates)
    getConfig: publicProcedure.query(async () => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      const [cfg] = await db.select().from(economyConfig).limit(1);
      return cfg ?? { creatorSplitPct: 70, platformSplitPct: 30, fireVoteConversionEnabled: true, fireVotesPerConversion: 50, coinsPerConversion: 10, fvDailyCoinCap: 100, minCashoutCents: 500 };
    }),

    // Admin: get all creator cashout requests
    adminGetCreatorCashouts: adminProcedure
      .input(z.object({ status: z.enum(['pending', 'approved', 'paid', 'on_hold', 'rejected', 'cancelled', 'all']).default('pending') }))
      .query(async ({ input }) => {
        const db = await getDb();
        if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
        const rows = await db.select().from(creatorCashouts)
          .where(input.status === 'all' ? undefined : eq(creatorCashouts.status, input.status))
          .orderBy(drizzleDesc(creatorCashouts.createdAt)).limit(100);
        const userIds = Array.from(new Set(rows.map(r => r.userId)));
        const userList = userIds.length > 0 ? await db.select({ id: users.id, name: users.name, artistName: users.artistName }).from(users).where(inArray(users.id, userIds)) : [];
        const userMap = Object.fromEntries(userList.map(u => [u.id, u]));
        return rows.map(r => ({ ...r, user: userMap[r.userId] ?? null }));
      }),

    // Admin: approve/pay/reject creator cashout
    adminResolveCreatorCashout: adminProcedure
      .input(z.object({ id: z.number(), action: z.enum(['approve', 'pay', 'on_hold', 'reject']), note: z.string().max(512).optional() }))
      .mutation(async ({ ctx, input }) => {
        const db = await getDb();
        if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
        const [cashout] = await db.select().from(creatorCashouts).where(eq(creatorCashouts.id, input.id)).limit(1);
        if (!cashout) throw new TRPCError({ code: 'NOT_FOUND' });
        const statusMap: Record<string, 'approved' | 'paid' | 'on_hold' | 'rejected'> = { approve: 'approved', pay: 'paid', on_hold: 'on_hold', reject: 'rejected' };
        const newStatus = statusMap[input.action];
        await db.update(creatorCashouts).set({ status: newStatus, adminNote: input.note, processedAt: new Date(), processedBy: ctx.user.id }).where(eq(creatorCashouts.id, input.id));
        // If rejected, release the held funds back to available
        if (newStatus === 'rejected') {
          const [wallet] = await db.select().from(liveRewards).where(eq(liveRewards.userId, cashout.userId)).limit(1);
          if (wallet) {
            await db.update(liveRewards).set({
              available: (wallet.available ?? 0) + cashout.amountCents,
              pending: Math.max(0, (wallet.pending ?? 0) - cashout.amountCents),
            }).where(eq(liveRewards.userId, cashout.userId));
          }
        }
        // If paid, finalize withdrawal
        if (newStatus === 'paid') {
          const [wallet] = await db.select().from(liveRewards).where(eq(liveRewards.userId, cashout.userId)).limit(1);
          if (wallet) {
            await db.update(liveRewards).set({
              pending: Math.max(0, (wallet.pending ?? 0) - cashout.amountCents),
              lifetimeWithdrawn: (wallet.lifetimeWithdrawn ?? 0) + cashout.amountCents,
            }).where(eq(liveRewards.userId, cashout.userId));
          }
        }
        try {
          const { notifications: notifTable } = await import('../drizzle/schema');
          const statusLabel = newStatus === 'paid' ? 'paid' : newStatus === 'approved' ? 'approved' : newStatus === 'on_hold' ? 'put on hold' : 'rejected';
          await db.insert(notifTable).values({
            userId: cashout.userId,
            type: 'cashout_resolved',
            title: `Cashout ${statusLabel}`,
            body: `Your $${(cashout.amountCents / 100).toFixed(2)} creator cashout was ${statusLabel}.${input.note ? ` Note: ${input.note}` : ''}`,
            link: '/wallet',
          });
        } catch {}
        return { success: true };
      }),

    // Admin: update economy config
    adminUpdateConfig: adminProcedure
      .input(z.object({
        creatorSplitPct: z.number().int().min(0).max(100).optional(),
        fireVoteConversionEnabled: z.boolean().optional(),
        fireVotesPerConversion: z.number().int().min(1).optional(),
        coinsPerConversion: z.number().int().min(1).optional(),
        fvDailyCoinCap: z.number().int().min(0).optional(),
        fvWeeklyCoinCap: z.number().int().min(0).optional(),
        fvMonthlyCoinCap: z.number().int().min(0).optional(),
        minCashoutCents: z.number().int().min(0).optional(),
        cashAppEnabled: z.boolean().optional(),
        paypalEnabled: z.boolean().optional(),
        applePayEnabled: z.boolean().optional(),
        fraudAutoFreezeEnabled: z.boolean().optional(),
        fraudRapidGiftThreshold: z.number().int().min(1).optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        const db = await getDb();
        if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
        const updates: Record<string, any> = { updatedBy: ctx.user.id };
        if (input.creatorSplitPct !== undefined) { updates.creatorSplitPct = input.creatorSplitPct; updates.platformSplitPct = 100 - input.creatorSplitPct; }
        if (input.fireVoteConversionEnabled !== undefined) updates.fireVoteConversionEnabled = input.fireVoteConversionEnabled;
        if (input.fireVotesPerConversion !== undefined) updates.fireVotesPerConversion = input.fireVotesPerConversion;
        if (input.coinsPerConversion !== undefined) updates.coinsPerConversion = input.coinsPerConversion;
        if (input.fvDailyCoinCap !== undefined) updates.fvDailyCoinCap = input.fvDailyCoinCap;
        if (input.fvWeeklyCoinCap !== undefined) updates.fvWeeklyCoinCap = input.fvWeeklyCoinCap;
        if (input.fvMonthlyCoinCap !== undefined) updates.fvMonthlyCoinCap = input.fvMonthlyCoinCap;
        if (input.minCashoutCents !== undefined) updates.minCashoutCents = input.minCashoutCents;
        if (input.cashAppEnabled !== undefined) updates.cashAppEnabled = input.cashAppEnabled;
        if (input.paypalEnabled !== undefined) updates.paypalEnabled = input.paypalEnabled;
        if (input.applePayEnabled !== undefined) updates.applePayEnabled = input.applePayEnabled;
        if (input.fraudAutoFreezeEnabled !== undefined) updates.fraudAutoFreezeEnabled = input.fraudAutoFreezeEnabled;
        if (input.fraudRapidGiftThreshold !== undefined) updates.fraudRapidGiftThreshold = input.fraudRapidGiftThreshold;
        await db.update(economyConfig).set(updates);
        return { success: true };
      }),

    // Admin: get fraud logs
    adminGetFraudLogs: adminProcedure
      .input(z.object({ resolved: z.boolean().optional(), limit: z.number().int().default(50) }))
      .query(async ({ input }) => {
        const db = await getDb();
        if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
        const conditions = [];
        if (input.resolved !== undefined) conditions.push(eq(fraudLogs.resolved, input.resolved));
        const rows = await db.select().from(fraudLogs)
          .where(conditions.length > 0 ? and(...conditions) : undefined)
          .orderBy(drizzleDesc(fraudLogs.createdAt)).limit(input.limit);
        const userIds = Array.from(new Set(rows.map(r => r.userId)));
        const userList = userIds.length > 0 ? await db.select({ id: users.id, name: users.name, artistName: users.artistName }).from(users).where(inArray(users.id, userIds)) : [];
        const userMap = Object.fromEntries(userList.map(u => [u.id, u]));
        return rows.map(r => ({ ...r, user: userMap[r.userId] ?? null }));
      }),

    // Admin: resolve fraud log
    adminResolveFraudLog: adminProcedure
      .input(z.object({ id: z.number(), note: z.string().max(512).optional(), freezeUser: z.boolean().default(false) }))
      .mutation(async ({ ctx, input }) => {
        const db = await getDb();
        if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
        const [log] = await db.select().from(fraudLogs).where(eq(fraudLogs.id, input.id)).limit(1);
        if (!log) throw new TRPCError({ code: 'NOT_FOUND' });
        await db.update(fraudLogs).set({ resolved: true, resolvedBy: ctx.user.id, resolvedAt: new Date(), resolvedNote: input.note }).where(eq(fraudLogs.id, input.id));
        if (input.freezeUser) {
          const [wallet] = await db.select().from(liveRewards).where(eq(liveRewards.userId, log.userId)).limit(1);
          if (wallet) await db.update(liveRewards).set({ isFrozen: true, frozenReason: `Fraud: ${log.type}` }).where(eq(liveRewards.userId, log.userId));
        }
        return { success: true };
      }),

    // Admin: manage gift catalog
    adminGetGifts: adminProcedure.query(async () => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      return db.select().from(giftTypes).orderBy(giftTypes.sortOrder);
    }),

    adminUpdateGift: adminProcedure
      .input(z.object({
        id: z.number(),
        name: z.string().max(64).optional(),
        emoji: z.string().max(8).optional(),
        description: z.string().max(256).optional(),
        coinCost: z.number().int().min(1).optional(),
        rarity: z.enum(['common', 'uncommon', 'rare', 'epic', 'legendary', 'mythic']).optional(),
        isActive: z.boolean().optional(),
        sortOrder: z.number().int().optional(),
      }))
      .mutation(async ({ input }) => {
        const db = await getDb();
        if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
        const { id, ...updates } = input;
        const filtered = Object.fromEntries(Object.entries(updates).filter(([, v]) => v !== undefined));
        if (Object.keys(filtered).length > 0) await db.update(giftTypes).set(filtered).where(eq(giftTypes.id, id));
        return { success: true };
      }),

    // Admin: grant Fire Votes to a user
    adminGrantFireVotes: adminProcedure
      .input(z.object({ userId: z.number(), amount: z.number().int().min(1), reason: z.string().max(256).optional() }))
      .mutation(async ({ input }) => {
        const db = await getDb();
        if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
        const [fvBal] = await db.select().from(fireVoteBalances).where(eq(fireVoteBalances.userId, input.userId)).limit(1);
        if (fvBal) {
          const newBal = (fvBal.balance ?? 0) + input.amount;
          await db.update(fireVoteBalances).set({ balance: newBal, lifetimeEarned: (fvBal.lifetimeEarned ?? 0) + input.amount }).where(eq(fireVoteBalances.userId, input.userId));
          await db.insert(walletTransactions).values({ userId: input.userId, currency: 'fire_votes', type: 'admin_grant', amount: input.amount, balanceAfter: newBal, note: input.reason });
        } else {
          await db.insert(fireVoteBalances).values({ userId: input.userId, balance: input.amount, lifetimeEarned: input.amount });
          await db.insert(walletTransactions).values({ userId: input.userId, currency: 'fire_votes', type: 'admin_grant', amount: input.amount, balanceAfter: input.amount, note: input.reason });
        }
        return { success: true };
      }),
  }),

  // ─── Stream Sessions & Summaries ──────────────────────────
  stream: router({
    // Admin starts a live session
    start: adminProcedure
      .input(z.object({
        streamTitle: z.string().default('Live Stream'),
        youtubeUrl: z.string().optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        const db = await getDb();
        if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
        const { liveSessions } = await import('../drizzle/schema');
        await db.update(liveSessions).set({ isActive: false, endedAt: new Date() }).where(eq(liveSessions.isActive, true));
        const [result] = await db.insert(liveSessions).values({
          creatorId: ctx.user.id,
          streamTitle: input.streamTitle,
          youtubeUrl: input.youtubeUrl,
          isActive: true,
          startedAt: new Date(),
        });
        return { success: true, sessionId: (result as any).insertId };
      }),

    // Admin ends a live session and generates summary
    end: adminProcedure
      .input(z.object({
        sessionId: z.number().int().optional(),
        totalViews: z.number().int().default(0),
        peakViewers: z.number().int().default(0),
        totalLikes: z.number().int().default(0),
        newFollowers: z.number().int().default(0),
      }))
      .mutation(async ({ ctx, input }) => {
        const db = await getDb();
        if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
        const { liveSessions, streamSummaries, gifts: giftsTable, liveRewards: liveRewardsTable, notifications } = await import('../drizzle/schema');
        const now = new Date();
        let session: any = null;
        if (input.sessionId) {
          const rows = await db.select().from(liveSessions).where(eq(liveSessions.id, input.sessionId)).limit(1);
          session = rows[0];
        } else {
          const rows = await db.select().from(liveSessions).where(eq(liveSessions.isActive, true)).limit(1);
          session = rows[0];
        }
        if (!session) throw new TRPCError({ code: 'NOT_FOUND', message: 'No active session found' });
        await db.update(liveSessions).set({ isActive: false, endedAt: now }).where(eq(liveSessions.id, session.id));
        const durationSeconds = Math.floor((now.getTime() - new Date(session.startedAt).getTime()) / 1000);
        const sessionGifts = await db.select().from(giftsTable)
          .where(and(
            eq(giftsTable.toUserId, session.creatorId),
            sql`${giftsTable.createdAt} >= ${session.startedAt}`,
            sql`${giftsTable.createdAt} <= ${now}`,
          ));
        const totalGifts = sessionGifts.length;
        const totalCoinsGifted = sessionGifts.reduce((s: number, g: any) => s + (g.coinCost || 0), 0);
        const giftMap: Record<string, { count: number; coinsTotal: number }> = {};
        for (const g of sessionGifts) {
          const name = String(g.giftTypeId);
          if (!giftMap[name]) giftMap[name] = { count: 0, coinsTotal: 0 };
          giftMap[name].count++;
          giftMap[name].coinsTotal += g.coinCost || 0;
        }
        const giftBreakdown = Object.entries(giftMap).map(([giftName, d]) => ({ giftName, ...d })).sort((a, b) => b.count - a.count);
        const gifterMap: Record<number, { userId: number; name: string; coins: number; giftCount: number }> = {};
        for (const g of sessionGifts) {
          const uid = g.fromUserId;
          if (!gifterMap[uid]) gifterMap[uid] = { userId: uid, name: `User ${uid}`, coins: 0, giftCount: 0 };
          gifterMap[uid].coins += g.coinCost || 0;
          gifterMap[uid].giftCount++;
        }
        const topGifters = Object.values(gifterMap).sort((a, b) => b.coins - a.coins).slice(0, 10);
        const lrRows = await db.select().from(liveRewardsTable).where(eq(liveRewardsTable.userId, session.creatorId));
        const totalLiveRewards = lrRows[0]?.available ?? 0;
        const avgViewers = input.peakViewers > 0 ? Math.floor(input.peakViewers * 0.6) : 0;
        const [summaryResult] = await db.insert(streamSummaries).values({
          creatorId: session.creatorId,
          sessionId: session.id,
          streamTitle: session.streamTitle || 'Live Stream',
          startedAt: session.startedAt,
          endedAt: now,
          durationSeconds,
          totalViews: input.totalViews,
          peakViewers: input.peakViewers,
          avgViewers,
          totalGifts,
          totalCoinsGifted,
          totalLiveRewards,
          totalFireVotes: 0,
          totalLikes: input.totalLikes,
          newFollowers: input.newFollowers,
          topGifters: JSON.stringify(topGifters),
          giftBreakdown: JSON.stringify(giftBreakdown),
          likeBreakdown: JSON.stringify([]),
          engagementSummary: JSON.stringify({ totalGifts, totalCoinsGifted }),
        });
        const summaryId = (summaryResult as any).insertId;
        await db.insert(notifications).values({
          userId: session.creatorId,
          type: 'stream_summary_ready',
          title: '📊 Stream Summary Ready',
          body: `Your stream "${session.streamTitle}" ended. ${totalGifts} gifts, ${totalCoinsGifted} coins earned.`,
          link: '/stream-history',
          isRead: false,
        } as any);
        return { success: true, summaryId };
      }),

    getSummary: protectedProcedure
      .input(z.object({ summaryId: z.number().int() }))
      .query(async ({ ctx, input }) => {
        const db = await getDb();
        if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
        const { streamSummaries } = await import('../drizzle/schema');
        const rows = await db.select().from(streamSummaries).where(eq(streamSummaries.id, input.summaryId)).limit(1);
        if (!rows[0]) throw new TRPCError({ code: 'NOT_FOUND' });
        if (rows[0].creatorId !== ctx.user.id && ctx.user.role !== 'admin') throw new TRPCError({ code: 'FORBIDDEN' });
        return rows[0];
      }),

    getHistory: protectedProcedure
      .input(z.object({ userId: z.number().int().optional(), limit: z.number().int().default(20), offset: z.number().int().default(0) }))
      .query(async ({ ctx, input }) => {
        const db = await getDb();
        if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
        const { streamSummaries } = await import('../drizzle/schema');
        const targetId = input.userId ?? ctx.user.id;
        if (targetId !== ctx.user.id && ctx.user.role !== 'admin') throw new TRPCError({ code: 'FORBIDDEN' });
        return db.select().from(streamSummaries)
          .where(eq(streamSummaries.creatorId, targetId))
          .orderBy(desc(streamSummaries.createdAt))
          .limit(input.limit)
          .offset(input.offset);
      }),

    getLatestSummary: protectedProcedure.query(async ({ ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      const { streamSummaries } = await import('../drizzle/schema');
      const rows = await db.select().from(streamSummaries)
        .where(eq(streamSummaries.creatorId, ctx.user.id))
        .orderBy(desc(streamSummaries.createdAt))
        .limit(1);
      return rows[0] ?? null;
    }),

    getLiveStatus: publicProcedure
      .input(z.object({ userId: z.number().int() }))
      .query(async ({ input }) => {
        const db = await getDb();
        if (!db) return { isLive: false, sessionId: null as number | null, streamTitle: null as string | null, youtubeUrl: null as string | null };
        const { liveSessions } = await import('../drizzle/schema');
        const rows = await db.select().from(liveSessions)
          .where(and(eq(liveSessions.creatorId, input.userId), eq(liveSessions.isActive, true)))
          .limit(1);
        if (!rows[0]) return { isLive: false, sessionId: null as number | null, streamTitle: null as string | null, youtubeUrl: null as string | null };
        return { isLive: true, sessionId: rows[0].id, streamTitle: rows[0].streamTitle, youtubeUrl: rows[0].youtubeUrl };
      }),

    getActiveLive: publicProcedure.query(async () => {
      const db = await getDb();
      if (!db) return null;
      const { liveSessions } = await import('../drizzle/schema');
      const rows = await db.select().from(liveSessions).where(eq(liveSessions.isActive, true)).limit(1);
      return rows[0] ?? null;
    }),
  }),

  // -- News / Instagram Feed ------------------------------------
  news: router({
    // Returns live Instagram posts (requires INSTAGRAM_ACCESS_TOKEN + INSTAGRAM_USER_ID env vars)
    // Falls back to empty array if not configured — frontend shows static fallback
    getPosts: publicProcedure.query(async () => {
      const now = Date.now();
      if (igCache && now - igCache.fetchedAt < CACHE_TTL_MS) return igCache.posts;

      const posts = await fetchInstagramPosts({ accountHandle: "murdermittenmedia" });
      // Do not cache an empty failure. A manual refresh can recover as soon as
      // credentials, network connectivity, or Meta's API are healthy again.
      if (posts.length > 0) igCache = { posts, fetchedAt: now };

      return posts.map((post) => ({
        id: post.id,
        caption: post.caption,
        permalink: post.permalink,
        mediaType: post.mediaType,
        thumbnailUrl: post.thumbnailUrl,
        mediaUrl: post.mediaUrl,
        timestamp: post.timestamp,
        likeCount: post.likes,
        commentsCount: post.comments,
      }));
    }),
    getArticles: publicProcedure.query(async () => getAllArticles()),
    getArticle: publicProcedure
      .input(z.object({ slug: z.string().min(1).max(512) }))
      .query(async ({ input }) => getArticleBySlug(input.slug)),
    getComments: publicProcedure
      .input(z.object({ slug: z.string().min(1).max(512) }))
      .query(async ({ input }) => {
        const article = await getArticleBySlug(input.slug);
        return article ? getArticleComments(article.id) : [];
      }),
    addComment: protectedProcedure
      .input(z.object({ slug: z.string().min(1).max(512), body: z.string().trim().min(1).max(2000) }))
      .mutation(async ({ ctx, input }) => {
        const db = await getDb();
        if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
        const article = await getArticleBySlug(input.slug);
        if (!article?.isPublished) throw new TRPCError({ code: "NOT_FOUND", message: "Article not found" });
        const result = await createArticleComment({ articleId: article.id, userId: ctx.user.id, body: input.body });
        await db.update(articles).set({ commentCount: sql`${articles.commentCount} + 1` }).where(eq(articles.id, article.id));
        return { id: Number((result as any)[0]?.insertId ?? 0) };
      }),
    adminHideComment: adminProcedure
      .input(z.object({ id: z.number().int().positive() }))
      .mutation(async ({ input }) => {
        await hideArticleComment(input.id);
        return { success: true as const };
      }),
  }),

  // Stripe payment integration
  stripe: router({
    getReviewPlusStatus: protectedProcedure.query(async ({ ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const [membership] = await db.select().from(reviewPlusMemberships)
        .where(and(eq(reviewPlusMemberships.userId, ctx.user.id), eq(reviewPlusMemberships.status, "active")))
        .orderBy(desc(reviewPlusMemberships.createdAt)).limit(1);
      const active = !!membership && (!membership.currentPeriodEnd || membership.currentPeriodEnd.getTime() > Date.now());
      const lineSkipCredits = active ? await getUserLineSkipCredits(ctx.user.id) : 0;
      return { active, membership: active ? membership : null, lineSkipCredits };
    }),

    updateReviewPlusChatBanner: protectedProcedure
      .input(z.object({
        chatAccent: z.enum(["gold", "crimson", "violet"]),
        chatIcon: z.enum(["crown", "fire", "star"]),
        chatStyle: z.enum(["banner", "outline"]),
      }))
      .mutation(async ({ ctx, input }) => {
        const db = await getDb();
        if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
        const [membership] = await db.select().from(reviewPlusMemberships)
          .where(and(eq(reviewPlusMemberships.userId, ctx.user.id), eq(reviewPlusMemberships.status, "active")))
          .orderBy(desc(reviewPlusMemberships.createdAt)).limit(1);
        const active = !!membership && (!membership.currentPeriodEnd || membership.currentPeriodEnd.getTime() > Date.now());
        if (!active || !membership) throw new TRPCError({ code: "FORBIDDEN", message: "An active Review+ membership is required to customize chat." });
        await db.update(reviewPlusMemberships).set(input).where(eq(reviewPlusMemberships.id, membership.id));
        return { success: true as const, ...input };
      }),

    createReviewPlusCheckout: protectedProcedure
      .input(z.object({ origin: z.string().url() }))
      .mutation(async ({ ctx, input }) => {
        const stripe = new Stripe(process.env.STRIPE_SECRET_KEY || "");
        const session = await stripe.checkout.sessions.create({
          mode: "subscription",
          customer_email: ctx.user.email ?? undefined,
          client_reference_id: String(ctx.user.id),
          metadata: { kind: "music_review_plus", user_id: String(ctx.user.id) },
          line_items: [{
            price_data: {
              currency: "usd",
              product_data: { name: "Murder Mitten Review+", description: "Unlimited Vote To Skip and premium live-review access" },
              unit_amount: REVIEW_PLUS_MONTHLY_PRICE_CENTS,
              recurring: { interval: "month" },
            },
            quantity: 1,
          }],
          success_url: `${input.origin}/review?review_plus_success=true&session_id={CHECKOUT_SESSION_ID}`,
          cancel_url: `${input.origin}/review?review_plus_canceled=true`,
        });
        if (!session.url) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Stripe did not return a checkout URL" });
        return { checkoutUrl: session.url };
      }),

    confirmReviewPlusCheckout: protectedProcedure
      .input(z.object({ sessionId: z.string().min(10) }))
      .mutation(async ({ ctx, input }) => {
        const stripe = new Stripe(process.env.STRIPE_SECRET_KEY || "");
        let session: Stripe.Checkout.Session;
        try {
          session = await stripe.checkout.sessions.retrieve(input.sessionId);
        } catch {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Review+ payment session could not be found." });
        }
        if (session.payment_status !== "paid" || session.mode !== "subscription" || session.metadata?.kind !== "music_review_plus") {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Review+ payment has not been completed." });
        }
        if (session.metadata.user_id !== String(ctx.user.id)) {
          throw new TRPCError({ code: "FORBIDDEN", message: "This payment does not belong to your account." });
        }
        const db = await getDb();
        if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
        const existing = await db.select({ id: reviewPlusMemberships.id }).from(reviewPlusMemberships)
          .where(eq(reviewPlusMemberships.stripeCheckoutSessionId, input.sessionId)).limit(1);
        if (existing[0]) return { success: true as const, alreadyActive: true as const };
        const subscriptionId = typeof session.subscription === "string" ? session.subscription : null;
        let currentPeriodEnd: Date | null = null;
        if (subscriptionId) {
          const subscription = await stripe.subscriptions.retrieve(subscriptionId) as Stripe.Subscription & { current_period_end?: number };
          if (typeof subscription.current_period_end === "number") currentPeriodEnd = new Date(subscription.current_period_end * 1000);
        }
        await db.insert(reviewPlusMemberships).values({
          userId: ctx.user.id,
          stripeCheckoutSessionId: input.sessionId,
          stripeSubscriptionId: subscriptionId,
          status: "active",
          currentPeriodEnd,
        });
        await grantLineSkipCredits(ctx.user.id, REVIEW_PLUS_BILLING_CYCLE_LINE_SKIPS);
        return { success: true as const, alreadyActive: false as const, lineSkipCreditsGranted: REVIEW_PLUS_BILLING_CYCLE_LINE_SKIPS as 5 };
      }),

    preparePaidSubmissionAudio: protectedProcedure
      .input(z.object({
        fileBase64: z.string().min(1).max(27962028),
        fileName: z.string().min(1).max(256),
        mimeType: reviewAudioMimeSchema.default("audio/mpeg"),
      }))
      .mutation(async ({ ctx, input }) => {
        const { bytes: buffer, ext } = validateReviewAudioUpload(input);
        const profile = await getArtistProfile(ctx.user.id);
        const artistName = profile?.artistName ?? ctx.user.artistName ?? ctx.user.name ?? "Unknown Artist";
        const key = `queue-submissions/${Date.now()}-${artistName.replace(/[^a-z0-9]/gi, "_")}.${ext}`;
        const { key: storedKey, url } = await storagePut(key, buffer, input.mimeType);
        return { fileKey: storedKey, fileUrl: url };
      }),

    createPaidSubmissionCheckout: protectedProcedure
      .input(z.object({
        submissionType: z.enum(["youtube", "file"]),
        songTitle: z.string().min(1).max(128),
        youtubeUrl: z.string().max(512).optional(),
        fileKey: z.string().max(512).optional(),
        fileUrl: z.string().max(512).optional(),
        contactInfo: z.string().max(256).optional(),
        paidSubmissionType: z.enum(["reentry5", "reentry10", "skip"]),
        origin: z.string().url(),
      }))
      .mutation(async ({ ctx, input }) => {
        if (input.submissionType === "youtube" && !input.youtubeUrl) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "A YouTube URL is required for this submission." });
        }
        if (input.submissionType === "file" && (!input.fileKey || !input.fileUrl)) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "The uploaded audio file is not ready for payment." });
        }
        if (input.submissionType === "file") validateReviewAudioReference(input.fileKey!, input.fileUrl!);
        const identity = getReviewIdentity(ctx);
        await assertReviewSubmissionAllowance(identity);
        const queueState = await getQueueState();
        if (queueState?.playbackMode !== "paid_only") {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Paid re-entry is disabled. The limit is two tracks per device/IP per day; buy add-ons for a submitted track instead." });
        }
        const option = MUSIC_REVIEW_PAID_OPTIONS.find((candidate) => candidate.type === input.paidSubmissionType);
        if (!option) throw new TRPCError({ code: "BAD_REQUEST", message: "Invalid Music Review payment option." });
        const profile = await getArtistProfile(ctx.user.id);
        const artistName = profile?.artistName ?? ctx.user.artistName ?? ctx.user.name ?? "Unknown Artist";
        const activeSession = await getOrCreateActiveMusicReviewSession();
        const reservedId = await createLimitedReviewSubmission({
          userId: ctx.user.id, musicReviewSessionId: activeSession.id, artistName, songTitle: input.songTitle,
          submissionType: input.submissionType, youtubeUrl: input.youtubeUrl ?? null,
          fileKey: input.fileKey ?? null, fileUrl: input.fileUrl ?? null, contactInfo: input.contactInfo ?? null,
          isPaidSubmission: true, paidSubmissionType: input.paidSubmissionType, paidSubmissionConfirmed: false,
          skippedLine: input.paidSubmissionType === "skip", skipPaymentConfirmed: false, status: "pending", position: 0,
        }, identity);
        const stripe = new Stripe(process.env.STRIPE_SECRET_KEY || "");
        const metadata = {
          kind: "music_review_paid_submission",
          user_id: String(ctx.user.id),
          reserved_submission_id: String(reservedId),
          paid_submission_type: input.paidSubmissionType,
          submission_type: input.submissionType,
          song_title: input.songTitle,
          artist_name: artistName,
          youtube_url: input.youtubeUrl ?? "",
          file_key: input.fileKey ?? "",
          file_url: input.fileUrl ?? "",
          contact_info: input.contactInfo ?? "",
        };
        try {
          const session = await stripe.checkout.sessions.create({
            payment_method_types: ["card"],
            mode: "payment",
            customer_email: ctx.user.email ?? undefined,
            client_reference_id: String(ctx.user.id),
            metadata,
            line_items: [{
              price_data: {
                currency: "usd",
                product_data: {
                  name: `Music Review Re-entry — ${input.songTitle}`,
                  description: option.label,
                },
                unit_amount: option.price * 100,
              },
              quantity: 1,
            }],
            success_url: `${input.origin}/review?paid_submission_success=true&session_id={CHECKOUT_SESSION_ID}`,
            cancel_url: `${input.origin}/review?paid_submission_canceled=true`,
          });
          if (!session.url) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Stripe did not return a checkout URL" });
          return { checkoutUrl: session.url };
        } catch (error: any) {
          if (error instanceof TRPCError) throw error;
          throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: error?.message || "Unable to start Music Review checkout" });
        }
      }),

    confirmPaidSubmissionCheckout: protectedProcedure
      .input(z.object({ sessionId: z.string().min(10) }))
      .mutation(async ({ ctx, input }) => {
        const stripe = new Stripe(process.env.STRIPE_SECRET_KEY || "");
        let session: Stripe.Checkout.Session;
        try {
          session = await stripe.checkout.sessions.retrieve(input.sessionId);
        } catch {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Music Review payment session could not be found." });
        }
        if (session.payment_status !== "paid" || session.metadata?.kind !== "music_review_paid_submission") {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Music Review payment has not been completed." });
        }
        if (session.metadata.user_id !== String(ctx.user.id)) {
          throw new TRPCError({ code: "FORBIDDEN", message: "This payment does not belong to your account." });
        }
        const metadata = session.metadata;
        const paidType = metadata.paid_submission_type as "reentry5" | "reentry10" | "skip";
        const submissionType = metadata.submission_type as "youtube" | "file";
        if (!['reentry5', 'reentry10', 'skip'].includes(paidType) || !['youtube', 'file'].includes(submissionType) || !metadata.song_title || !metadata.artist_name) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Invalid Music Review payment metadata." });
        }
        const db = await getDb();
        if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
        const existing = await db.select({ id: reviewSubmissions.id })
          .from(reviewSubmissions)
          .where(and(eq(reviewSubmissions.userId, ctx.user.id), eq(reviewSubmissions.stripePaymentSessionId, input.sessionId)))
          .limit(1);
        if (existing[0]) return { success: true as const, submissionId: existing[0].id, alreadyCreated: true as const };
        const reservedId = Number(metadata.reserved_submission_id);
        if (Number.isInteger(reservedId) && reservedId > 0) {
          const [reserved] = await db.select().from(reviewSubmissions).where(and(eq(reviewSubmissions.id, reservedId), eq(reviewSubmissions.userId, ctx.user.id))).limit(1);
          if (!reserved) throw new TRPCError({ code: "NOT_FOUND", message: "Reserved submission not found." });
          await mutateReviewQueue(async () => {
            await db.update(reviewSubmissions).set({ paidSubmissionConfirmed: true, stripePaymentSessionId: input.sessionId }).where(eq(reviewSubmissions.id, reservedId));
            if (paidType === "skip") await confirmSkipPayment(reservedId);
          });
          return { success: true as const, submissionId: reservedId, alreadyCreated: reserved.paidSubmissionConfirmed };
        }
        const identity = getReviewIdentity(ctx);
        await assertReviewSubmissionAllowance(identity);
        const activeSession = await getOrCreateActiveMusicReviewSession();
        await createLimitedReviewSubmission({
          userId: ctx.user.id,
          musicReviewSessionId: activeSession.id,
          artistName: metadata.artist_name,
          songTitle: metadata.song_title,
          submissionType,
          youtubeUrl: metadata.youtube_url || null,
          fileKey: metadata.file_key || null,
          fileUrl: metadata.file_url || null,
          contactInfo: metadata.contact_info || null,
          skippedLine: paidType === "skip",
          skipPaymentConfirmed: paidType === "skip",
          isPaidSubmission: true,
          paidSubmissionType: paidType,
          paidSubmissionConfirmed: true,
          stripePaymentSessionId: input.sessionId,
          status: "pending",
          position: 0,
        }, identity);
        return { success: true as const, submissionId: Number((await db.select({ id: reviewSubmissions.id }).from(reviewSubmissions).where(and(eq(reviewSubmissions.userId, ctx.user.id), eq(reviewSubmissions.stripePaymentSessionId, input.sessionId))).limit(1))[0]?.id ?? 0), alreadyCreated: false as const };
      }),

    createSkipCheckoutSession: protectedProcedure
      .input(z.object({
        submissionId: z.number().int().positive().optional(),
        skipType: z.enum(["skip", "bundle3"]),
        origin: z.string().url(),
      }))
      .mutation(async ({ ctx, input }) => {
        const db = await getDb();
        if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
        const [submission] = input.submissionId ? await db.select({
          id: reviewSubmissions.id,
          userId: reviewSubmissions.userId,
          songTitle: reviewSubmissions.songTitle,
          artistName: reviewSubmissions.artistName,
          status: reviewSubmissions.status,
          skippedLine: reviewSubmissions.skippedLine,
        }).from(reviewSubmissions).where(and(
          eq(reviewSubmissions.id, input.submissionId),
          eq(reviewSubmissions.userId, ctx.user.id),
        )).limit(1) : [];
        if (input.submissionId && (!submission || submission.status === "removed" || submission.status === "reviewed")) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "That queue submission is no longer eligible for a skip." });
        }
        if (submission?.skippedLine) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "That submission has already been moved up." });
        }

        const amount = getSkipLinePriceCents(input.skipType);
        const stripe = new Stripe(process.env.STRIPE_SECRET_KEY || "");
        try {
          const session = await stripe.checkout.sessions.create({
            payment_method_types: ["card"],
            mode: "payment",
            customer_email: ctx.user.email ?? undefined,
            client_reference_id: `${ctx.user.id}:${submission?.id ?? "balance"}`,
            metadata: {
              kind: "music_review_skip",
              user_id: String(ctx.user.id),
              ...(submission ? { submission_id: String(submission.id) } : {}),
              skip_type: input.skipType,
            },
            line_items: [{
              price_data: {
                currency: "usd",
                product_data: {
                  name: input.skipType === "bundle3" ? "Music Review — 3 Line Skips" : `Music Review Skip — ${submission?.songTitle ?? "Add to balance"}`,
                  description: submission ? `${submission.artistName} · ${getSkipLineLabel(input.skipType)}` : getSkipLineLabel(input.skipType),
                },
                unit_amount: amount,
              },
              quantity: 1,
            }],
            success_url: `${input.origin}/review?skip_paid=true&session_id={CHECKOUT_SESSION_ID}`,
            cancel_url: `${input.origin}/review?skip_canceled=true`,
          });
          if (!session.url) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Stripe did not return a checkout URL" });
          return { checkoutUrl: session.url };
        } catch (error: any) {
          if (error instanceof TRPCError) throw error;
          throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: error?.message || "Unable to start Stripe checkout" });
        }
      }),

    confirmSkipCheckout: protectedProcedure
      .input(z.object({ sessionId: z.string().min(10) }))
      .mutation(async ({ ctx, input }) => {
        const stripe = new Stripe(process.env.STRIPE_SECRET_KEY || "");
        const session = await stripe.checkout.sessions.retrieve(input.sessionId);
        if (session.payment_status !== "paid" || session.metadata?.kind !== "music_review_skip") {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Stripe payment has not been completed." });
        }
        if (session.metadata.user_id !== String(ctx.user.id)) {
          throw new TRPCError({ code: "FORBIDDEN", message: "This payment does not belong to your account." });
        }
        const submissionId = session.metadata.submission_id ? Number(session.metadata.submission_id) : null;
        const skipType = session.metadata.skip_type as "skip" | "bundle3";
        if ((submissionId !== null && !Number.isInteger(submissionId)) || !["skip", "bundle3"].includes(skipType)) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Invalid skip payment metadata." });
        }
        if (skipType === "bundle3") {
          await grantLineSkipCredits(ctx.user.id, 3);
          return { success: true, submissionId: null, creditsAdded: 3 };
        }
        const db = await getDb();
        if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
        if (submissionId === null) {
          await grantLineSkipCredits(ctx.user.id, 1);
          return { success: true, submissionId: null, creditsAdded: 1 };
        }
        const [submission] = await db.select({ id: reviewSubmissions.id, userId: reviewSubmissions.userId, skippedLine: reviewSubmissions.skippedLine })
          .from(reviewSubmissions).where(and(eq(reviewSubmissions.id, submissionId), eq(reviewSubmissions.userId, ctx.user.id))).limit(1);
        if (!submission) throw new TRPCError({ code: "NOT_FOUND", message: "Queue submission not found." });
        if (!submission.skippedLine) {
          await db.update(reviewSubmissions).set({
            skippedLine: true,
            skipPaymentConfirmed: true,
            isPaidSubmission: true,
            paidSubmissionType: skipType,
          }).where(eq(reviewSubmissions.id, submissionId));
        }
        return { success: true, submissionId };
      }),

    createCheckoutSession: protectedProcedure
      .input((val: unknown) => {
        const obj = val as any;
        if (typeof obj?.packageId !== "string") throw new Error("packageId required");
        if (typeof obj?.origin !== "string" || !/^https?:\/\//.test(obj.origin)) throw new Error("origin required");
        return { packageId: obj.packageId, origin: obj.origin };
      })
      .mutation(async ({ ctx, input }) => {
        const stripe = new Stripe(process.env.STRIPE_SECRET_KEY || "");
        const { packageId } = input;
        const user = ctx.user;

        const amount = getPromoPackagePriceCents(packageId);
        if (!amount) {
          console.error("[Stripe] Invalid package ID", { packageId });
          throw new TRPCError({ code: "BAD_REQUEST", message: `Invalid package: ${packageId}` });
        }

        try {
          const session = await stripe.checkout.sessions.create({
            payment_method_types: ["card"],
            mode: "payment",
            customer_email: user.email ?? undefined,
            client_reference_id: user.id.toString(),
            metadata: {
              user_id: user.id.toString(),
              customer_email: user.email ?? "",
              customer_name: user.artistName || user.name || "Unknown",
              package_id: packageId,
            },
            line_items: [
              {
                price_data: {
                  currency: "usd",
                  product_data: {
                    name: `Murder Mitten Media Promo - ${getPromoPackageLabel(packageId)}`,
                    description: `Promo package: ${getPromoPackageLabel(packageId)}`,
                  },
                  unit_amount: amount,
                },
                quantity: 1,
              },
            ],
            success_url: `${input.origin}/promo?success=true&session_id={CHECKOUT_SESSION_ID}`,
            cancel_url: `${input.origin}/promo?canceled=true`,
            allow_promotion_codes: true,
          });

          if (!session.url) {
            console.error("[Stripe] Session created but no URL returned", { sessionId: session.id, packageId });
            throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Failed to generate checkout URL" });
          }

          console.log("[Stripe] Checkout session created successfully", { sessionId: session.id, packageId });
          return { checkoutUrl: session.url };
        } catch (error: any) {
          console.error("[Stripe] Checkout session creation failed", { error: error.message, packageId, stack: error.stack });
          throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: error.message || "Stripe checkout failed" });
        }
      }),

    confirmPromoCheckout: protectedProcedure
      .input(z.object({ sessionId: z.string().min(10) }))
      .mutation(async ({ ctx, input }) => {
        const stripe = new Stripe(process.env.STRIPE_SECRET_KEY || "");
        let session: Stripe.Checkout.Session;
        try {
          session = await stripe.checkout.sessions.retrieve(input.sessionId);
        } catch {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Promo payment session could not be found." });
        }
        if (session.payment_status !== "paid" || session.metadata?.package_id === undefined) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Promo payment has not been completed." });
        }
        if (session.metadata.user_id !== String(ctx.user.id)) {
          throw new TRPCError({ code: "FORBIDDEN", message: "This payment does not belong to your account." });
        }
        return {
          success: true as const,
          packageId: session.metadata.package_id,
          amountTotal: session.amount_total ?? 0,
        };
      }),
  }),

  // ─── Beat Marketplace ──────────────────────────────────────────
  beats: router({
    list: publicProcedure
      .input(z.object({
        search: z.string().trim().max(120).optional(),
        genre: z.string().trim().max(80).optional(),
        sort: z.enum(["newest", "alphabetical", "featured", "popular", "price_low"]).default("newest"),
      }).optional())
      .query(async ({ input }) => {
        const db = await getDb();
        if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
        const conditions = [eq(marketplaceBeats.status, "active")];
        if (input?.genre) conditions.push(eq(marketplaceBeats.genre, input.genre));
        if (input?.search) {
          const escaped = input.search.replace(/[\\%_]/g, "\\$&");
          conditions.push(sql`(${marketplaceBeats.title} LIKE ${`%${escaped}%`} OR ${marketplaceBeats.tags} LIKE ${`%${escaped}%`} OR ${marketplaceBeats.mood} LIKE ${`%${escaped}%`})`);
        }
        const ordering = input?.sort === "featured"
          ? [desc(marketplaceBeats.featured), desc(marketplaceBeats.createdAt)]
          : input?.sort === "popular"
            ? [desc(marketplaceBeats.salesCount), desc(marketplaceBeats.createdAt)]
            : input?.sort === "alphabetical"
              ? [asc(marketplaceBeats.title), desc(marketplaceBeats.createdAt)]
            : [desc(marketplaceBeats.createdAt)];
        const beats = await db.select({ beat: marketplaceBeats, producer: users })
          .from(marketplaceBeats)
          .leftJoin(users, eq(users.id, marketplaceBeats.producerId))
          .where(and(...conditions)).orderBy(...ordering).limit(100);
        const beatIds = beats.map(({ beat }) => beat.id);
        const licenses = beatIds.length
          ? await db.select().from(beatLicenses).where(and(inArray(beatLicenses.beatId, beatIds), eq(beatLicenses.isActive, true))).orderBy(asc(beatLicenses.sortOrder))
          : [];
        return beats.map(({ beat, producer }) => {
          const { masterFileKey: _masterFileKey, masterFileUrl: _masterFileUrl, ...publicBeat } = beat;
          return ({
          ...publicBeat,
          producerName: producer?.artistName || producer?.name || "Producer",
          producerAvatarUrl: producer?.avatarUrl || null,
          licenses: licenses.filter((license) => license.beatId === beat.id).map((license) => ({
            id: license.id, code: license.code, name: license.name, priceCents: license.priceCents, includesStems: license.includesStems,
          })),
        });
        });
      }),

    byProducer: publicProcedure
      .input(z.object({ producerId: z.number().int().positive() }))
      .query(async ({ input }) => {
        const db = await getDb();
        if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
        const beats = await db.select().from(marketplaceBeats)
          .where(and(eq(marketplaceBeats.producerId, input.producerId), eq(marketplaceBeats.status, "active")))
          .orderBy(desc(marketplaceBeats.createdAt)).limit(50);
        const beatIds = beats.map((beat) => beat.id);
        const licenses = beatIds.length
          ? await db.select().from(beatLicenses).where(and(inArray(beatLicenses.beatId, beatIds), eq(beatLicenses.isActive, true))).orderBy(asc(beatLicenses.sortOrder))
          : [];
        return beats.map((beat) => {
          const { masterFileKey: _masterFileKey, masterFileUrl: _masterFileUrl, ...publicBeat } = beat;
          return {
            ...publicBeat,
            licenses: licenses.filter((license) => license.beatId === beat.id).map((license) => ({
              id: license.id, name: license.name, code: license.code, priceCents: license.priceCents,
            })),
          };
        });
      }),

    getBySlug: publicProcedure
      .input(z.object({ slug: z.string().trim().min(1).max(180) }))
      .query(async ({ input }) => {
        const db = await getDb();
        if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
        const [row] = await db.select({ beat: marketplaceBeats, producer: users })
          .from(marketplaceBeats).leftJoin(users, eq(users.id, marketplaceBeats.producerId))
          .where(eq(marketplaceBeats.slug, input.slug)).limit(1);
        if (!row || (row.beat.status !== "active" && row.beat.status !== "sold_exclusive")) {
          throw new TRPCError({ code: "NOT_FOUND", message: "Beat not found" });
        }
        const licenses = await db.select().from(beatLicenses)
          .where(and(eq(beatLicenses.beatId, row.beat.id), eq(beatLicenses.isActive, true)))
          .orderBy(asc(beatLicenses.sortOrder));
        const isProProducer = !!(await getActiveBeatProducerMembership(row.beat.producerId));
        const directPaymentMethods = isProProducer
          ? await db.select({ provider: beatProducerDirectPaymentMethods.provider, destination: beatProducerDirectPaymentMethods.destination, instructions: beatProducerDirectPaymentMethods.instructions })
            .from(beatProducerDirectPaymentMethods)
            .where(and(eq(beatProducerDirectPaymentMethods.producerId, row.beat.producerId), eq(beatProducerDirectPaymentMethods.isActive, true)))
          : [];
        const { masterFileKey: _masterFileKey, masterFileUrl: _masterFileUrl, ...publicBeat } = row.beat;
        return {
          ...publicBeat,
          producerName: row.producer?.artistName || row.producer?.name || "Producer",
          producerAvatarUrl: row.producer?.avatarUrl || null,
          licenses: licenses.map((license) => ({ ...license, preset: parseBeatLicenseTerms(license.terms, license) })),
          directPaymentMethods,
        };
      }),

    genres: publicProcedure.query(async () => {
      const db = await getDb();
      if (!db) return [];
      const rows = await db.selectDistinct({ genre: marketplaceBeats.genre }).from(marketplaceBeats)
        .where(eq(marketplaceBeats.status, "active")).orderBy(asc(marketplaceBeats.genre));
      return rows.map((row) => row.genre);
    }),

    producer: router({
      plan: protectedProcedure.query(async ({ ctx }) => {
        const plan = await getBeatProducerPlan(ctx.user.id);
        return {
          isPro: plan.isPro,
          uploadsThisMonth: plan.uploadsThisMonth,
          uploadLimit: plan.isPro ? null : FREE_PRODUCER_UPLOAD_LIMIT,
          currentPeriodEnd: plan.membership?.currentPeriodEnd ?? null,
          trialEndsAt: plan.membership?.trialEndsAt ?? null,
          membershipStatus: plan.membership?.status ?? "inactive",
          cancelAtPeriodEnd: plan.membership?.cancelAtPeriodEnd ?? false,
          stripeSubscriptionId: plan.membership?.stripeSubscriptionId ?? null,
        };
      }),

      getTrialInvite: protectedProcedure
        .input(z.object({ token: z.string().trim().regex(/^[a-f0-9]{64}$/i, "Invalid Beat Pro invitation.") }))
        .query(async ({ ctx, input }) => {
          const db = await getDb();
          if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
          const [invite] = await db.select().from(beatProTrialInvites).where(eq(beatProTrialInvites.token, input.token)).limit(1);
          if (!invite) throw new TRPCError({ code: "NOT_FOUND", message: "This Beat Pro invitation is unavailable." });
          if (invite.status === "revoked" || invite.status === "redeemed") {
            throw new TRPCError({ code: "BAD_REQUEST", message: invite.status === "redeemed" ? "This Beat Pro invitation has already been used." : "This Beat Pro invitation was revoked." });
          }
          if (invite.expiresAt.getTime() <= Date.now()) {
            if (invite.status !== "expired") await db.update(beatProTrialInvites).set({ status: "expired" }).where(eq(beatProTrialInvites.id, invite.id));
            throw new TRPCError({ code: "BAD_REQUEST", message: "This Beat Pro invitation has expired." });
          }
          const [priorRedemption] = await db.select({ id: beatProTrialRedemptions.id, status: beatProTrialRedemptions.status })
            .from(beatProTrialRedemptions).where(eq(beatProTrialRedemptions.userId, ctx.user.id)).limit(1);
          return {
            expiresAt: invite.expiresAt,
            trialDays: BEAT_PRO_TRIAL_DAYS,
            annualPriceCents: BEAT_PRO_ANNUAL_PRICE_CENTS,
            alreadyUsedByThisAccount: priorRedemption?.status === "redeemed",
          };
        }),

      startTrialInviteCheckout: protectedProcedure
        .input(z.object({ token: z.string().trim().regex(/^[a-f0-9]{64}$/i, "Invalid Beat Pro invitation."), origin: z.string().url() }))
        .mutation(async ({ ctx, input }) => {
          const db = await getDb();
          if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
          const [invite, activeMembership, priorRedemption] = await Promise.all([
            db.select().from(beatProTrialInvites).where(eq(beatProTrialInvites.token, input.token)).limit(1),
            getActiveBeatProducerMembership(ctx.user.id),
            db.select().from(beatProTrialRedemptions).where(eq(beatProTrialRedemptions.userId, ctx.user.id)).limit(1),
          ]);
          const record = invite[0];
          const userEmail = ctx.user.email?.trim().toLowerCase();
          if (!record || !userEmail) throw new TRPCError({ code: "BAD_REQUEST", message: "A signed-in account with an email address is required to start your Beat Pro trial." });
          if (record.status === "redeemed" || record.status === "revoked" || record.expiresAt.getTime() <= Date.now()) {
            if (record.status !== "expired" && record.expiresAt.getTime() <= Date.now()) await db.update(beatProTrialInvites).set({ status: "expired" }).where(eq(beatProTrialInvites.id, record.id));
            throw new TRPCError({ code: "BAD_REQUEST", message: "This Beat Pro invitation is no longer available." });
          }
          if (activeMembership) throw new TRPCError({ code: "BAD_REQUEST", message: "Beat Pro is already active on this account." });
          const redemption = priorRedemption[0];
          if (redemption?.status === "redeemed") throw new TRPCError({ code: "BAD_REQUEST", message: "This account has already used its Beat Pro trial." });
          const stripe = new Stripe(process.env.STRIPE_SECRET_KEY || "");
          if (redemption?.stripeCheckoutSessionId) {
            const existing = await stripe.checkout.sessions.retrieve(redemption.stripeCheckoutSessionId);
            if (existing.status === "open" && existing.url) return { checkoutUrl: existing.url };
          }
          let redemptionId = redemption?.id;
          if (!redemptionId) {
            const inserted = await db.insert(beatProTrialRedemptions).values({ inviteId: record.id, userId: ctx.user.id });
            redemptionId = Number((inserted as any)[0]?.insertId ?? (inserted as any).insertId);
          }
          if (!Number.isInteger(redemptionId) || redemptionId <= 0) {
            throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Could not reserve this Beat Pro trial." });
          }
          const session = await stripe.checkout.sessions.create({
            mode: "subscription",
            customer_email: userEmail,
            client_reference_id: String(ctx.user.id),
            metadata: { kind: "beat_producer_pro", user_id: String(ctx.user.id), beat_pro_trial_invite_id: String(record.id), beat_pro_trial_redemption_id: String(redemptionId) },
            payment_method_collection: "always",
            subscription_data: {
              trial_end: Math.floor(Date.now() / 1000) + BEAT_PRO_TRIAL_DAYS * 24 * 60 * 60,
              metadata: { kind: "beat_producer_pro", user_id: String(ctx.user.id), beat_pro_trial_invite_id: String(record.id), beat_pro_trial_redemption_id: String(redemptionId) },
            },
            line_items: [{ price_data: { currency: "usd", product_data: { name: "Murder Mitten Beat Pro Annual", description: "30 days included, then $50/year until canceled. Unlimited Beat Marketplace uploads and 100% producer marketplace earnings." }, unit_amount: BEAT_PRO_ANNUAL_PRICE_CENTS, recurring: { interval: "year" } }, quantity: 1 }],
            success_url: `${input.origin}/beats/producer?pro_trial_success=true&session_id={CHECKOUT_SESSION_ID}`,
            cancel_url: `${input.origin}/beats/pro-invite/${record.token}?checkout_canceled=true`,
          });
          if (!session.url) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Stripe did not return a checkout URL." });
          await db.update(beatProTrialRedemptions).set({ inviteId: record.id, status: "checkout_started", stripeCheckoutSessionId: session.id }).where(eq(beatProTrialRedemptions.id, redemptionId));
          return { checkoutUrl: session.url };
        }),

      cancelSubscription: protectedProcedure
        .mutation(async ({ ctx }) => {
          const membership = await getActiveBeatProducerMembership(ctx.user.id);
          if (!membership?.stripeSubscriptionId) {
            throw new TRPCError({ code: "BAD_REQUEST", message: "There is no self-managed Beat Pro subscription to cancel on this account." });
          }
          if (membership.cancelAtPeriodEnd) return { alreadyScheduled: true as const, endsAt: membership.currentPeriodEnd };
          const stripe = new Stripe(process.env.STRIPE_SECRET_KEY || "");
          const subscription = await stripe.subscriptions.update(membership.stripeSubscriptionId, { cancel_at_period_end: true });
          await updateBeatProducerSubscription(subscription);
          const subscriptionState = subscription as Stripe.Subscription & { current_period_end?: number };
          return { alreadyScheduled: false as const, endsAt: typeof subscriptionState.current_period_end === "number" ? new Date(subscriptionState.current_period_end * 1000) : membership.currentPeriodEnd };
        }),

      importYouTube: protectedProcedure
        .input(z.object({ url: z.string().trim().min(1).max(500) }))
        .mutation(async ({ ctx, input }) => {
          await requireBeatPro(ctx.user.id, "YouTube beat import");
          return fetchYouTubeMetadata(input.url);
        }),

      importYouTubeChannel: protectedProcedure
        .input(z.object({ url: z.string().trim().min(1).max(500) }))
        .mutation(async ({ ctx, input }) => {
          await requireBeatPro(ctx.user.id, "YouTube channel beat import");
          return fetchYouTubeChannelVideos(input.url);
        }),

      publishYouTubeBeats: protectedProcedure
        .input(z.object({
          videos: z.array(z.object({
            videoId: z.string().regex(/^[A-Za-z0-9_-]{11}$/),
            title: z.string().trim().min(1).max(512),
            canonicalUrl: z.string().url(),
            thumbnailUrl: z.string().url().nullable().optional(),
            genre: z.string().trim().min(1).max(80).default("Hip-Hop"),
          })).min(1).max(50),
          licenses: z.array(beatLicenseInput).min(1).max(3),
        }))
        .mutation(async ({ ctx, input }) => {
          await requireBeatPro(ctx.user.id, "YouTube channel beat import");
          const db = await getDb();
          if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
          const producerName = ctx.user.artistName || ctx.user.name || "Producer";
          if (input.licenses.some((license) => license.code === "exclusive" && license.priceCents === 0)) {
            throw new TRPCError({ code: "BAD_REQUEST", message: "Free pricing is available for non-exclusive leases only." });
          }
          const results: Array<{ id: number; title: string; duplicate?: boolean }> = [];
          for (const video of input.videos) {
            const parsed = parseYouTubeUrl(video.canonicalUrl);
            if (!parsed || parsed.videoId !== video.videoId) throw new TRPCError({ code: "BAD_REQUEST", message: "One of the selected YouTube videos is invalid." });
            const [duplicate] = await db.select({ id: marketplaceBeats.id }).from(marketplaceBeats)
              .where(and(eq(marketplaceBeats.producerId, ctx.user.id), eq(marketplaceBeats.youtubeUrl, parsed.canonicalUrl))).limit(1);
            if (duplicate) { results.push({ id: duplicate.id, title: video.title, duplicate: true }); continue; }
            const baseSlug = video.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "youtube-beat";
            const slug = `${baseSlug}-${Date.now().toString(36)}-${video.videoId.slice(0, 4)}`.slice(0, 180);
            const insert = await db.insert(marketplaceBeats).values({
              producerId: ctx.user.id,
              licenseProducerName: producerName,
              slug,
              title: video.title,
              genre: video.genre,
              artworkUrl: video.thumbnailUrl || null,
              youtubeUrl: parsed.canonicalUrl,
              masterDeliveryStatus: "producer_required",
              previewFileKey: `youtube/${video.videoId}`,
              previewFileUrl: parsed.canonicalUrl,
              previewStartSeconds: 0,
              previewTagSource: "none",
              previewTagAtSeconds: 0,
              masterFileKey: `youtube/${video.videoId}/master-pending`,
              masterFileUrl: "",
              status: "active",
            });
            const beatId = Number((insert as any)[0]?.insertId ?? (insert as any).insertId);
            await db.insert(beatLicenses).values(input.licenses.map((license, index) => {
              const terms = createBeatLicenseTerms(license);
              return { beatId, code: license.code, name: terms.name, priceCents: license.priceCents, terms: JSON.stringify(terms), includesStems: terms.includesStems, sortOrder: index };
            }));
            results.push({ id: beatId, title: video.title });
          }
          await ensureProducerAccountLabel(ctx.user.id);
          return { created: results.filter((item) => !item.duplicate).length, skipped: results.filter((item) => item.duplicate).length, results };
        }),

      mine: protectedProcedure.query(async ({ ctx }) => {
        const db = await getDb();
        if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
        const beats = await db.select().from(marketplaceBeats).where(eq(marketplaceBeats.producerId, ctx.user.id)).orderBy(desc(marketplaceBeats.createdAt));
        const ids = beats.map((beat) => beat.id);
        const licenses = ids.length ? await db.select().from(beatLicenses).where(inArray(beatLicenses.beatId, ids)).orderBy(asc(beatLicenses.sortOrder)) : [];
        return beats.map((beat) => ({
          ...beat,
          licenses: licenses.filter((license) => license.beatId === beat.id).map((license) => ({ ...license, preset: parseBeatLicenseTerms(license.terms, license) })),
        }));
      }),

      downloadMaster: protectedProcedure
        .input(z.object({ id: z.number().int().positive() }))
        .query(async ({ ctx, input }) => {
          const db = await getDb();
          if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
          const [beat] = await db.select().from(marketplaceBeats)
            .where(and(eq(marketplaceBeats.id, input.id), eq(marketplaceBeats.producerId, ctx.user.id))).limit(1);
          if (!beat) throw new TRPCError({ code: "NOT_FOUND", message: "That beat is not in your catalogue." });
          if (beat.masterDeliveryStatus === "producer_required" || !beat.masterFileUrl) {
            throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Upload the owned master audio before downloading this YouTube-imported beat." });
          }
          const extension = beat.masterFileKey.split(".").pop()?.replace(/[^a-z0-9]/gi, "") || "audio";
          const safeTitle = beat.title.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "") || "beat";
          return { url: await storageGetSignedUrl(beat.masterFileKey), filename: `${safeTitle}.${extension}` };
        }),

      lastLeaseOptions: protectedProcedure.query(async ({ ctx }) => {
        const db = await getDb();
        if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
        const [latestBeat] = await db.select({ id: marketplaceBeats.id }).from(marketplaceBeats)
          .where(eq(marketplaceBeats.producerId, ctx.user.id)).orderBy(desc(marketplaceBeats.createdAt)).limit(1);
        if (!latestBeat) return null;
        const licenses = await db.select().from(beatLicenses).where(eq(beatLicenses.beatId, latestBeat.id)).orderBy(asc(beatLicenses.sortOrder));
        return { beatId: latestBeat.id, licenses: licenses.map((license) => ({ ...license, preset: parseBeatLicenseTerms(license.terms, license) })) };
      }),

      previewTagAudio: protectedProcedure
        .input(z.object({
          source: z.enum(["purchase_now", "purchase_today", "mitten", "custom"]),
          existingCustomTagFileKey: z.string().max(512).nullable().optional(),
        }))
        .query(async ({ ctx, input }) => {
          if (input.source !== "custom") {
            const selected = DEFAULT_BEAT_PREVIEW_TAGS[input.source];
            const audio = await downloadPreviewTag(selected.key);
            return { audioBase64: audio.toString("base64"), mimeType: selected.mimeType };
          }
          const key = input.existingCustomTagFileKey;
          if (!key || !key.startsWith(`beat-marketplace/${ctx.user.id}/tags/`)) {
            throw new TRPCError({ code: "BAD_REQUEST", message: "Choose a custom tag file first." });
          }
          const audio = await downloadPreviewTag(key);
          return { audioBase64: audio.toString("base64"), mimeType: audioMimeTypeForName(key) };
        }),

      directPaymentMethods: protectedProcedure.query(async ({ ctx }) => {
        await requireBeatPro(ctx.user.id, "Direct producer payments");
        const db = await getDb();
        if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
        return db.select().from(beatProducerDirectPaymentMethods)
          .where(eq(beatProducerDirectPaymentMethods.producerId, ctx.user.id));
      }),

      saveDirectPaymentMethods: protectedProcedure
        // The producer dashboard exposes seven destinations: Cash App, PayPal,
        // Zelle, Venmo, Apple Pay, Chime, and one flexible "Other" option.
        .input(z.object({ methods: z.array(beatDirectPaymentMethodInput).min(1).max(7) }))
        .mutation(async ({ ctx, input }) => {
          await requireBeatPro(ctx.user.id, "Direct producer payments");
          const db = await getDb();
          if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
          if (new Set(input.methods.map((method) => method.provider)).size !== input.methods.length) {
            throw new TRPCError({ code: "BAD_REQUEST", message: "Each payment destination can only be saved once." });
          }
          for (const method of input.methods) {
            if (method.isActive && !method.destination) {
              throw new TRPCError({ code: "BAD_REQUEST", message: `Add a destination for ${method.provider}.` });
            }
            await db.insert(beatProducerDirectPaymentMethods).values({
              producerId: ctx.user.id,
              provider: method.provider,
              destination: method.destination,
              instructions: method.instructions || null,
              isActive: method.isActive,
            }).onDuplicateKeyUpdate({ set: {
              destination: method.destination,
              instructions: method.instructions || null,
              isActive: method.isActive,
              updatedAt: new Date(),
            } });
          }
          return { success: true as const };
        }),

      directPaymentRequests: protectedProcedure.query(async ({ ctx }) => {
        await requireBeatPro(ctx.user.id, "Direct producer payments");
        const db = await getDb();
        if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
        const rows = await db.select({ request: beatDirectPayments, sale: beatSales, buyer: users })
          .from(beatDirectPayments)
          .innerJoin(beatSales, eq(beatSales.id, beatDirectPayments.saleId))
          .leftJoin(users, eq(users.id, beatDirectPayments.buyerId))
          .where(eq(beatDirectPayments.producerId, ctx.user.id))
          .orderBy(desc(beatDirectPayments.createdAt));
        return rows.map(({ request, sale, buyer }) => ({ ...request, sale, buyerName: buyer?.artistName || buyer?.name || "Buyer" }));
      }),

      confirmDirectPayment: protectedProcedure
        .input(z.object({ id: z.number().int().positive(), producerNote: z.string().trim().max(512).optional() }))
        .mutation(async ({ ctx, input }) => {
          await requireBeatPro(ctx.user.id, "Direct producer payments");
          const db = await getDb();
          if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
          const [request] = await db.select().from(beatDirectPayments)
            .where(and(eq(beatDirectPayments.id, input.id), eq(beatDirectPayments.producerId, ctx.user.id))).limit(1);
          if (!request) throw new TRPCError({ code: "NOT_FOUND", message: "Direct payment request not found." });
          if (request.status !== "submitted") throw new TRPCError({ code: "BAD_REQUEST", message: "Confirm only a payment that the buyer has marked as sent." });
          const result = await fulfillDirectBeatSale(request.saleId, ctx.user.id);
          await db.update(beatDirectPayments).set({ status: "confirmed", producerNote: input.producerNote || null, confirmedAt: new Date(), confirmedBy: ctx.user.id })
            .where(eq(beatDirectPayments.id, request.id));
          await db.insert(notifications).values({
            userId: request.buyerId,
            type: "beat_direct_payment_confirmed",
            title: "Producer payment confirmed",
            body: "Your beat license, agreement, and master download are ready in My Orders.",
            link: "/account/orders",
          });
          return { success: true as const, saleId: result.sale.id, contractId: result.contract.id };
        }),

      uploadFiles: protectedProcedure
        .input(z.object({
          title: z.string().trim().min(1).max(160),
          replaceBeatId: z.number().int().positive().optional(),
          masterName: z.string().min(1).max(255),
          masterBase64: z.string().min(1),
          masterMimeType: z.enum(["audio/mpeg", "audio/wav", "audio/mp4", "audio/x-m4a"]).default("audio/mpeg"),
          previewStartSeconds: z.number().int().min(0).max(60 * 60).default(0),
          browserPreviewBase64: z.string().optional(),
          browserPreviewMimeType: z.literal("audio/wav").optional(),
          previewTag: beatPreviewTagInput.default({ source: "none", atSeconds: 0 }),
          existingPreviewTagFileKey: z.string().max(512).nullable().optional(),
          existingPreviewTagFileUrl: z.string().max(512).nullable().optional(),
          artworkName: z.string().max(255).optional(),
          artworkBase64: z.string().optional(),
          artworkMimeType: z.enum(["image/jpeg", "image/png", "image/webp"]).optional(),
        }))
        .mutation(async ({ ctx, input }) => {
          const db = await getDb();
          if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
          const plan = await getBeatProducerPlan(ctx.user.id);
          if (!input.replaceBeatId && !plan.isPro && plan.uploadsThisMonth >= FREE_PRODUCER_UPLOAD_LIMIT) {
            throw new TRPCError({ code: "FORBIDDEN", message: "Free producers can publish up to 10 beats each month. Upgrade to Beat Pro for unlimited uploads." });
          }
          if (!plan.isPro && input.previewTag.source !== "none") {
            throw new TRPCError({ code: "FORBIDDEN", message: "Tagged audio previews are available with Beat Pro ($10/month or $50/year)." });
          }
          if (input.replaceBeatId) {
            const [existingBeat] = await db.select({ id: marketplaceBeats.id }).from(marketplaceBeats)
              .where(and(eq(marketplaceBeats.id, input.replaceBeatId), eq(marketplaceBeats.producerId, ctx.user.id))).limit(1);
            if (!existingBeat) throw new TRPCError({ code: "NOT_FOUND", message: "Beat not found" });
          }
          const masterBuffer = Buffer.from(input.masterBase64, "base64");
          if (masterBuffer.length > 20 * 1024 * 1024) {
            throw new TRPCError({ code: "PAYLOAD_TOO_LARGE", message: "Beat audio must be under 20MB." });
          }
          const safeTitle = input.title.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase() || "beat";
          const masterExt = input.masterName.split(".").pop()?.toLowerCase() || "wav";
          const previewTag = await resolveBeatPreviewTag({
            userId: ctx.user.id,
            tag: input.previewTag,
            existingCustomTag: { key: input.existingPreviewTagFileKey ?? null, url: input.existingPreviewTagFileUrl ?? null },
          });
          const browserPreview = input.browserPreviewBase64 ? Buffer.from(input.browserPreviewBase64, "base64") : null;
          if (browserPreview && (input.browserPreviewMimeType !== "audio/wav" || browserPreview.length < 64_000 || browserPreview.length > 5_600_000)) {
            throw new TRPCError({ code: "BAD_REQUEST", message: "The browser preview is invalid. Rebuild the 30-second preview and try again." });
          }
          if (!browserPreview) {
            throw new TRPCError({ code: "BAD_REQUEST", message: "The 30-second client preview must be built in your browser before upload. Select the audio again and wait for Build & Listen to finish." });
          }
          const previewBuffer = browserPreview;
          const previewMimeType = "audio/wav";
          const previewExtension = "wav";
          const [preview, master] = await Promise.all([
            storagePut(`beat-marketplace/${ctx.user.id}/previews/${Date.now()}-${safeTitle}.${previewExtension}`, previewBuffer, previewMimeType),
            storagePut(`beat-marketplace/${ctx.user.id}/masters/${Date.now()}-${safeTitle}.${masterExt}`, masterBuffer, input.masterMimeType),
          ]);
          let artworkUrl: string | null = null;
          if (input.artworkBase64 && input.artworkMimeType) {
            const artworkBuffer = Buffer.from(input.artworkBase64, "base64");
            if (artworkBuffer.length > 3 * 1024 * 1024) throw new TRPCError({ code: "PAYLOAD_TOO_LARGE", message: "Artwork must be under 3MB." });
            const artworkExt = input.artworkName?.split(".").pop()?.toLowerCase() || "jpg";
            artworkUrl = (await storagePut(`beat-marketplace/${ctx.user.id}/artwork/${Date.now()}-${safeTitle}.${artworkExt}`, artworkBuffer, input.artworkMimeType)).url;
          }
          return { previewFileKey: preview.key, previewFileUrl: preview.url, previewStartSeconds: input.previewStartSeconds, previewTagSource: previewTag.source, previewTagFileKey: previewTag.fileKey, previewTagFileUrl: previewTag.fileUrl, previewTagAtSeconds: previewTag.atSeconds, masterFileKey: master.key, masterFileUrl: master.url, artworkUrl };
        }),

      uploadArtwork: protectedProcedure
        .input(z.object({
          title: z.string().trim().min(1).max(160),
          artworkName: z.string().min(1).max(255),
          artworkBase64: z.string().min(1),
          artworkMimeType: z.enum(["image/jpeg", "image/png", "image/webp"]),
        }))
        .mutation(async ({ ctx, input }) => {
          const artworkBuffer = Buffer.from(input.artworkBase64, "base64");
          if (artworkBuffer.length > 3 * 1024 * 1024) throw new TRPCError({ code: "PAYLOAD_TOO_LARGE", message: "Artwork must be under 3MB." });
          const safeTitle = input.title.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase() || "beat";
          const extension = input.artworkName.split(".").pop()?.toLowerCase() || "jpg";
          const artwork = await storagePut(`beat-marketplace/${ctx.user.id}/artwork/${Date.now()}-${safeTitle}.${extension}`, artworkBuffer, input.artworkMimeType);
          return { artworkUrl: artwork.url };
        }),

      create: protectedProcedure
        .input(z.object({
          title: z.string().trim().min(1).max(160),
          licenseProducerName: z.string().trim().min(1, "Enter the producer name for the license agreement.").max(160),
          genre: z.string().trim().min(1).max(80),
          bpm: z.number().int().min(30).max(300).nullable().optional(),
          musicalKey: z.string().trim().max(24).nullable().optional(),
          mood: z.string().trim().max(120).nullable().optional(),
          description: z.string().trim().max(3000).nullable().optional(),
          tags: z.string().trim().max(320).nullable().optional(),
          artworkUrl: z.string().max(512).nullable().optional(),
          previewFileKey: z.string().min(1).max(512),
          previewFileUrl: z.string().min(1).max(512),
          previewStartSeconds: z.number().int().min(0).max(60 * 60).default(0),
          previewTagSource: z.enum(BEAT_PREVIEW_TAG_SOURCES).default("none"),
          previewTagFileKey: z.string().max(512).nullable().optional(),
          previewTagFileUrl: z.string().max(512).nullable().optional(),
          previewTagAtSeconds: z.number().int().min(0).max(29).default(0),
          masterFileKey: z.string().min(1).max(512),
          masterFileUrl: z.string().min(1).max(512),
          status: z.enum(["draft", "active"]).default("active"),
          licenses: z.array(beatLicenseInput).min(1).max(3),
        }))
        .mutation(async ({ ctx, input }) => {
          const db = await getDb();
          if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
          const producerStoragePrefix = `beat-marketplace/${ctx.user.id}/`;
          if (!input.previewFileKey.startsWith(producerStoragePrefix) || !input.masterFileKey.startsWith(producerStoragePrefix)) {
            throw new TRPCError({ code: "FORBIDDEN", message: "Beat files must be uploaded from your producer workspace." });
          }
          const plan = await getBeatProducerPlan(ctx.user.id);
          if (!plan.isPro && plan.uploadsThisMonth >= FREE_PRODUCER_UPLOAD_LIMIT) {
            throw new TRPCError({ code: "FORBIDDEN", message: "Free producers can publish up to 10 beats each month. Upgrade to Beat Pro for unlimited uploads." });
          }
          if (input.licenses.some((license) => license.code === "exclusive" && license.priceCents === 0)) {
            throw new TRPCError({ code: "BAD_REQUEST", message: "Free pricing is available for non-exclusive leases only." });
          }
          const baseSlug = input.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "beat";
          const slug = `${baseSlug}-${Date.now().toString(36)}`.slice(0, 180);
          const insert = await db.insert(marketplaceBeats).values({
            producerId: ctx.user.id, licenseProducerName: input.licenseProducerName, slug, title: input.title, genre: input.genre, bpm: input.bpm ?? null, musicalKey: input.musicalKey ?? null,
            mood: input.mood ?? null, description: input.description ?? null, tags: input.tags ?? null, artworkUrl: input.artworkUrl ?? null,
            previewFileKey: input.previewFileKey, previewFileUrl: input.previewFileUrl, previewStartSeconds: input.previewStartSeconds,
            previewTagSource: input.previewTagSource, previewTagFileKey: input.previewTagFileKey ?? null, previewTagFileUrl: input.previewTagFileUrl ?? null, previewTagAtSeconds: input.previewTagAtSeconds,
            masterFileKey: input.masterFileKey, masterFileUrl: input.masterFileUrl, status: input.status,
          });
          const beatId = Number((insert as any)[0]?.insertId ?? (insert as any).insertId);
          await db.insert(beatLicenses).values(input.licenses.map((license, index) => {
            const terms = createBeatLicenseTerms(license);
            return { beatId, code: license.code, name: terms.name, priceCents: license.priceCents, terms: JSON.stringify(terms), includesStems: terms.includesStems, sortOrder: index };
          }));
          await ensureProducerAccountLabel(ctx.user.id);
          return { id: beatId, slug };
        }),

      update: protectedProcedure
        .input(z.object({
          id: z.number().int().positive(),
          title: z.string().trim().min(1).max(160),
          licenseProducerName: z.string().trim().min(1, "Enter the producer name for the license agreement.").max(160),
          genre: z.string().trim().min(1).max(80),
          bpm: z.number().int().min(30).max(300).nullable().optional(),
          musicalKey: z.string().trim().max(24).nullable().optional(),
          mood: z.string().trim().max(120).nullable().optional(),
          description: z.string().trim().max(3000).nullable().optional(),
          tags: z.string().trim().max(320).nullable().optional(),
          artworkUrl: z.string().max(512).nullable().optional(),
          previewFileKey: z.string().min(1).max(512).optional(),
          previewFileUrl: z.string().min(1).max(512).optional(),
          previewStartSeconds: z.number().int().min(0).max(60 * 60).optional(),
          previewTagSource: z.enum(BEAT_PREVIEW_TAG_SOURCES).optional(),
          previewTagFileKey: z.string().max(512).nullable().optional(),
          previewTagFileUrl: z.string().max(512).nullable().optional(),
          previewTagAtSeconds: z.number().int().min(0).max(29).optional(),
          previewTag: beatPreviewTagInput.optional(),
          browserPreviewBase64: z.string().optional(),
          browserPreviewMimeType: z.literal("audio/wav").optional(),
          masterFileKey: z.string().min(1).max(512).optional(),
          masterFileUrl: z.string().min(1).max(512).optional(),
          status: z.enum(["draft", "active", "archived"]),
          licenses: z.array(beatLicenseInput).min(1).max(3),
        }))
        .mutation(async ({ ctx, input }) => {
          const db = await getDb();
          if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
          const [beat] = await db.select().from(marketplaceBeats).where(and(eq(marketplaceBeats.id, input.id), eq(marketplaceBeats.producerId, ctx.user.id))).limit(1);
          if (!beat) throw new TRPCError({ code: "NOT_FOUND", message: "Beat not found" });
          if (beat.status === "sold_exclusive") throw new TRPCError({ code: "BAD_REQUEST", message: "An exclusive sale has closed this beat from future licensing." });
          if (input.licenses.some((license) => license.code === "exclusive" && license.priceCents === 0)) {
            throw new TRPCError({ code: "BAD_REQUEST", message: "Free pricing is available for non-exclusive leases only." });
          }
          if (input.previewTag && input.previewTag.source !== "none") await requireBeatPro(ctx.user.id, "Tagged audio previews");
          const replacementFields = input.masterFileKey || input.masterFileUrl || input.previewFileKey || input.previewFileUrl
            ? { previewFileKey: input.previewFileKey, previewFileUrl: input.previewFileUrl, previewStartSeconds: input.previewStartSeconds, masterFileKey: input.masterFileKey, masterFileUrl: input.masterFileUrl, masterDeliveryStatus: "ready" as const,
              previewTagSource: input.previewTagSource ?? beat.previewTagSource, previewTagFileKey: input.previewTagFileKey ?? beat.previewTagFileKey, previewTagFileUrl: input.previewTagFileUrl ?? beat.previewTagFileUrl, previewTagAtSeconds: input.previewTagAtSeconds ?? beat.previewTagAtSeconds }
            : {};
          if ((input.masterFileKey || input.masterFileUrl || input.previewFileKey || input.previewFileUrl) && (!input.masterFileKey || !input.masterFileUrl || !input.previewFileKey || !input.previewFileUrl)) {
            throw new TRPCError({ code: "BAD_REQUEST", message: "Audio replacement is incomplete." });
          }
          const producerStoragePrefix = `beat-marketplace/${ctx.user.id}/`;
          if (input.masterFileKey && (!input.masterFileKey.startsWith(producerStoragePrefix) || !input.previewFileKey?.startsWith(producerStoragePrefix))) {
            throw new TRPCError({ code: "FORBIDDEN", message: "Replacement audio must come from your producer workspace." });
          }
          let tagOnlyFields: Record<string, unknown> = {};
          if (!input.masterFileKey && input.previewTag) {
            const resolvedTag = await resolveBeatPreviewTag({ userId: ctx.user.id, tag: input.previewTag, existingCustomTag: { key: beat.previewTagFileKey, url: beat.previewTagFileUrl } });
            const browserPreview = input.browserPreviewBase64 ? Buffer.from(input.browserPreviewBase64, "base64") : null;
            if (browserPreview && (input.browserPreviewMimeType !== "audio/wav" || browserPreview.length < 64_000 || browserPreview.length > 5_600_000)) {
              throw new TRPCError({ code: "BAD_REQUEST", message: "The browser preview is invalid. Rebuild the 30-second preview and try again." });
            }
            if (!browserPreview) {
              throw new TRPCError({ code: "BAD_REQUEST", message: "Rebuild the client preview before changing its tag. Replace the audio if your browser cannot build the preview." });
            }
            const preview = browserPreview;
            const storedPreview = await storagePut(`beat-marketplace/${ctx.user.id}/previews/${Date.now()}-tagged-preview.wav`, preview, "audio/wav");
            tagOnlyFields = { previewFileKey: storedPreview.key, previewFileUrl: storedPreview.url, previewTagSource: resolvedTag.source, previewTagFileKey: resolvedTag.fileKey, previewTagFileUrl: resolvedTag.fileUrl, previewTagAtSeconds: resolvedTag.atSeconds };
          }
          await db.update(marketplaceBeats).set({
            title: input.title, licenseProducerName: input.licenseProducerName, genre: input.genre, bpm: input.bpm ?? null, musicalKey: input.musicalKey ?? null,
            mood: input.mood ?? null, description: input.description ?? null, tags: input.tags ?? null,
            artworkUrl: input.artworkUrl ?? null, status: input.status, ...replacementFields, ...tagOnlyFields,
          }).where(eq(marketplaceBeats.id, beat.id));
          const existing = await db.select().from(beatLicenses).where(eq(beatLicenses.beatId, beat.id));
          for (let index = 0; index < input.licenses.length; index += 1) {
            const license = input.licenses[index];
            const terms = createBeatLicenseTerms(license);
            const current = existing.find((entry) => entry.code === license.code);
            const values = { name: terms.name, priceCents: license.priceCents, terms: JSON.stringify(terms), includesStems: terms.includesStems, isActive: true, sortOrder: index };
            if (current) await db.update(beatLicenses).set(values).where(eq(beatLicenses.id, current.id));
            else await db.insert(beatLicenses).values({ beatId: beat.id, code: license.code, ...values });
          }
          const removedCodes = existing.filter((entry) => !input.licenses.some((license) => license.code === entry.code)).map((entry) => entry.id);
          if (removedCodes.length) await db.update(beatLicenses).set({ isActive: false }).where(inArray(beatLicenses.id, removedCodes));
          return { success: true, id: beat.id, slug: beat.slug };
        }),

      bulkUpdateBeats: protectedProcedure
        .input(z.object({
          ids: z.array(z.number().int().positive()).min(1).max(50),
          tags: z.string().trim().max(320).optional(),
          prices: z.object({ basic: z.number().int().min(0).max(1_000_000).optional(), premium: z.number().int().min(0).max(1_000_000).optional(), exclusive: z.number().int().min(0).max(1_000_000).optional() }).optional(),
          artworkBase64: z.string().optional(),
          artworkMimeType: z.enum(["image/jpeg", "image/png", "image/webp"]).optional(),
          artworkName: z.string().max(255).optional(),
        }).refine((input) => input.tags !== undefined || input.prices !== undefined || input.artworkBase64 !== undefined, { message: "Choose at least one bulk edit." }))
        .mutation(async ({ ctx, input }) => {
          const db = await getDb();
          if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
          if (input.artworkBase64 && !input.artworkMimeType) throw new TRPCError({ code: "BAD_REQUEST", message: "Choose a valid cover image type." });
          let artworkUrl: string | undefined;
          if (input.artworkBase64 && input.artworkMimeType) {
            const artworkBuffer = Buffer.from(input.artworkBase64, "base64");
            if (artworkBuffer.length > 3 * 1024 * 1024) throw new TRPCError({ code: "PAYLOAD_TOO_LARGE", message: "Cover art must be under 3MB." });
            const extension = input.artworkName?.split(".").pop()?.toLowerCase() || "jpg";
            artworkUrl = (await storagePut(`beat-marketplace/${ctx.user.id}/artwork/${Date.now()}-bulk-cover.${extension}`, artworkBuffer, input.artworkMimeType)).url;
          }
          const beats = await db.select({ id: marketplaceBeats.id }).from(marketplaceBeats)
            .where(and(inArray(marketplaceBeats.id, input.ids), eq(marketplaceBeats.producerId, ctx.user.id)));
          if (beats.length !== input.ids.length) throw new TRPCError({ code: "BAD_REQUEST", message: "Select only your YouTube-imported beats." });
          if (input.prices?.exclusive === 0) throw new TRPCError({ code: "BAD_REQUEST", message: "Exclusive licenses cannot be free." });
          const fields: Record<string, unknown> = {};
          if (input.tags !== undefined) fields.tags = input.tags || null;
          if (artworkUrl !== undefined) fields.artworkUrl = artworkUrl;
          if (Object.keys(fields).length) await db.update(marketplaceBeats).set(fields).where(inArray(marketplaceBeats.id, input.ids));
          if (input.prices) {
            const licenses = await db.select().from(beatLicenses).where(inArray(beatLicenses.beatId, input.ids));
            for (const license of licenses) {
              const priceCents = input.prices[license.code as keyof typeof input.prices];
              if (priceCents === undefined) continue;
              let terms: Record<string, unknown> = {};
              try { terms = JSON.parse(license.terms) as Record<string, unknown>; } catch { /* preserve malformed legacy terms below */ }
              await db.update(beatLicenses).set({ priceCents, terms: JSON.stringify({ ...terms, priceCents }) }).where(eq(beatLicenses.id, license.id));
            }
          }
          return { updated: beats.length };
        }),

      suggestMetadata: protectedProcedure
        .input(z.object({ title: z.string().trim().min(1).max(160), genre: z.string().trim().max(80).optional(), bpm: z.number().int().min(30).max(300).optional(), musicalKey: z.string().trim().max(24).optional(), mood: z.string().trim().max(120).optional() }))
        .mutation(async ({ ctx, input }) => {
          await requireBeatPro(ctx.user.id, "AI metadata help");
          const artistName = ctx.user.artistName || ctx.user.name || "Independent producer";
          const city = ctx.user.city?.trim() || null;
          const result = await invokeLLM({
            model: "gpt-5-mini",
            messages: [
              { role: "system", content: "You write sharp, accurate Beat Marketplace metadata that sounds like a real producer wrote it and helps artists find the right beat. Make it specific to the supplied title, genre, BPM, key, mood, producer artist identity, and city. Use regional discovery wording only when it naturally fits the supplied genre and mood; a city is context, not proof of an affiliation or a reason to stereotype a sound. Use only facts supplied in the request. Never invent instruments, drums, samples, arrangements, sound design, subgenres, artist affiliations, street credibility, chart success, technical claims, or sample clearances. Never use another artist's name as a style comparison. Write a confident 150–260 character description using the supplied musical facts and a practical use case, not generic hype. Return exactly 8 distinct lowercase search tags, each 1–3 words, with no # symbols. Include a broad genre tag, precise supplied mood/use-case tags, BPM or key only if supplied, and one city-plus-genre discovery tag combining only the supplied city and broad genre when city is supplied. Use a subgenre tag only when it is explicitly supplied in the genre. Avoid vague tags such as fire, hard, vibes, new, or type beat unless the user supplied a specific artist reference (they did not)." },
              { role: "user", content: `Create discovery-ready metadata for this beat. Producer artist identity: ${artistName}. Producer city: ${city || "not provided"}. Beat title: ${input.title}. Genre: ${input.genre || "unspecified"}. BPM: ${input.bpm || "unspecified"}. Key: ${input.musicalKey || "unspecified"}. Mood: ${input.mood || "unspecified"}.` },
            ],
            outputSchema: {
              name: "beat_metadata",
              strict: true,
              schema: {
                type: "object",
                properties: {
                  description: { type: "string" },
                  tags: { type: "array", items: { type: "string" }, minItems: 8, maxItems: 8 },
                },
                required: ["description", "tags"],
                additionalProperties: false,
              },
            },
          });
          const raw = result.choices[0]?.message.content;
          const parsed = typeof raw === "string" ? JSON.parse(raw) : null;
          if (!parsed || typeof parsed.description !== "string" || !Array.isArray(parsed.tags)) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Metadata helper returned an invalid response." });
          const tags = Array.from(new Set(parsed.tags.map((tag: unknown) => String(tag).trim().toLowerCase()).filter(Boolean))).slice(0, 8);
          if (tags.length !== 8) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Metadata helper returned duplicate or incomplete tags. Please try again." });
          return { description: parsed.description.slice(0, 300), tags: tags.join(", ") };
        }),

      generateListingDraft: protectedProcedure
        .input(z.object({
          genre: z.string().trim().max(80).optional(),
          bpm: z.number().int().min(30).max(300).optional(),
          mood: z.string().trim().max(120).optional(),
          artistReferences: z.string().trim().max(180).optional(),
        }).refine((value) => [value.genre, value.bpm, value.mood, value.artistReferences].filter((item) => item !== undefined && item !== "").length >= 2, {
          message: "Choose at least two prompts: genre, BPM, mood, or artists.",
        }))
        .mutation(async ({ ctx, input }) => {
          await requireBeatPro(ctx.user.id, "The guided Beat Pro listing wizard");
          const artistName = ctx.user.artistName || ctx.user.name || "Independent producer";
          const city = ctx.user.city?.trim() || null;
          const result = await invokeLLM({
            model: "gpt-5-mini",
            messages: [
              { role: "system", content: "You create grounded, useful Beat Marketplace listing drafts. Only use information supplied in the request. Write one distinctive title in this exact marketplace-friendly format when artist references are supplied: Artist A x Artist B [regional or genre] type beat \"Original Title\". Use no artist name unless it was explicitly supplied by the producer. When no artist references are supplied, create a concise original title in quotation marks without any artist comparison. Never invent instruments, samples, arrangements, production credits, affiliations, technical musical facts, or scene claims. Return exactly 8 distinct lowercase search tags, 1–3 words each, no hashtag symbols. Include a city-plus-genre tag only when a city and genre are supplied. Never use vague tags such as fire, hard, vibes, new, or type beat. Do not invent a key." },
              { role: "user", content: `Draft a complete Beat Pro listing. Producer: ${artistName}. City: ${city || "not provided"}. Genre: ${input.genre || "not provided"}. BPM: ${input.bpm || "not provided"}. Mood: ${input.mood || "not provided"}. Artists who would fit this beat: ${input.artistReferences || "not provided"}.` },
            ],
            outputSchema: {
              name: "beat_listing_draft",
              strict: true,
              schema: {
                type: "object",
                properties: {
                  title: { type: "string" },
                  tags: { type: "array", items: { type: "string" }, minItems: 8, maxItems: 8 },
                },
                required: ["title", "tags"],
                additionalProperties: false,
              },
            },
          });
          const raw = result.choices[0]?.message.content;
          const parsed = typeof raw === "string" ? JSON.parse(raw) : null;
          const tags = Array.from(new Set((parsed?.tags ?? []).map((tag: unknown) => String(tag).trim().toLowerCase()).filter(Boolean))).slice(0, 8);
          if (!parsed || typeof parsed.title !== "string" || tags.length !== 8) {
            throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "The listing wizard returned an incomplete draft. Please try again." });
          }
          return { title: parsed.title.slice(0, 160), tags: tags.join(", ") };
        }),

      searchCoverImages: protectedProcedure
        .input(z.object({ query: z.string().trim().min(2).max(120), page: z.number().int().min(1).max(20).default(1) }))
        .query(async ({ ctx, input }) => {
          await requireBeatPro(ctx.user.id, "Cover art search");
          const googleKey = process.env.GOOGLE_CUSTOM_SEARCH_API_KEY || process.env.GOOGLE_SEARCH_API_KEY;
          const googleEngine = process.env.GOOGLE_CSE_ID || process.env.GOOGLE_SEARCH_ENGINE_ID;
          if (googleKey && googleEngine) {
            const googleUrl = new URL("https://www.googleapis.com/customsearch/v1");
            googleUrl.searchParams.set("key", googleKey);
            googleUrl.searchParams.set("cx", googleEngine);
            googleUrl.searchParams.set("q", input.query);
            googleUrl.searchParams.set("searchType", "image");
            googleUrl.searchParams.set("num", "10");
            const response = await fetch(googleUrl);
            if (response.ok) {
              const payload = await response.json() as { items?: Array<{ title?: string; link?: string; image?: { thumbnailLink?: string; contextLink?: string } }> };
              return (payload.items ?? []).flatMap((image) => image.link && image.image?.thumbnailLink ? [{ title: image.title || "Cover image", imageUrl: image.link, thumbnailUrl: image.image.thumbnailLink, sourceUrl: image.image.contextLink || image.link, source: "google" }] : []);
            }
          }
          const commonsUrl = new URL("https://commons.wikimedia.org/w/api.php");
          commonsUrl.searchParams.set("action", "query");
          commonsUrl.searchParams.set("format", "json");
          commonsUrl.searchParams.set("generator", "search");
          commonsUrl.searchParams.set("gsrsearch", `${input.query} filetype:bitmap`);
          commonsUrl.searchParams.set("gsrnamespace", "6");
          commonsUrl.searchParams.set("gsrlimit", "32");
          commonsUrl.searchParams.set("prop", "imageinfo");
          commonsUrl.searchParams.set("iiprop", "url");
          commonsUrl.searchParams.set("iiurlwidth", "800");
          const openverseUrl = new URL("https://api.openverse.org/v1/images/");
          openverseUrl.searchParams.set("q", input.query);
          openverseUrl.searchParams.set("page", String(input.page));
          openverseUrl.searchParams.set("page_size", "36");
          const [commonsResponse, openverseResponse] = await Promise.all([
            fetch(commonsUrl, { headers: { "user-agent": "MurderMittenMedia/1.0 cover discovery" } }),
            fetch(openverseUrl, { headers: { "user-agent": "MurderMittenMedia/1.0 cover discovery" } }),
          ]);
          const commonsPayload = commonsResponse.ok
            ? await commonsResponse.json() as { query?: { pages?: Record<string, { title?: string; imageinfo?: Array<{ url?: string; thumburl?: string; descriptionurl?: string }> }> } }
            : null;
          const openversePayload = openverseResponse.ok
            ? await openverseResponse.json() as { results?: Array<{ title?: string; url?: string; thumbnail?: string; foreign_landing_url?: string; source?: string; creator?: string; license?: string; license_version?: string }> }
            : null;
          const commonsResults = Object.values(commonsPayload?.query?.pages ?? {}).flatMap((page) => {
            const image = page.imageinfo?.[0];
            if (!image?.url || !image.thumburl) return [];
            return [{ title: (page.title || "Cover image").replace(/^File:/, ""), imageUrl: image.url, thumbnailUrl: image.thumburl, sourceUrl: image.descriptionurl || image.url, source: "Wikimedia Commons", attribution: "Wikimedia Commons" }];
          });
          const openverseResults = (openversePayload?.results ?? []).flatMap((image) => {
            if (!image.url || !image.thumbnail) return [];
            const license = image.license ? `${image.license.toUpperCase()}${image.license_version ? ` ${image.license_version}` : ""}` : "Open license";
            return [{ title: image.title || "Cover image", imageUrl: image.url, thumbnailUrl: image.thumbnail, sourceUrl: image.foreign_landing_url || image.url, source: image.source || "Openverse", attribution: `${image.creator || "Unknown creator"} · ${license}` }];
          });
          const results = [...openverseResults, ...commonsResults];
          const seen = new Set<string>();
          const uniqueResults = results.filter((image) => {
            if (seen.has(image.imageUrl)) return false;
            seen.add(image.imageUrl);
            return true;
          });
          if (!uniqueResults.length) throw new TRPCError({ code: "BAD_GATEWAY", message: "Cover search is temporarily unavailable." });
          return uniqueResults.slice(0, 48);
        }),

      setStatus: protectedProcedure
        .input(z.object({ id: z.number().int().positive(), status: z.enum(["draft", "active", "archived"]) }))
        .mutation(async ({ ctx, input }) => {
          const db = await getDb();
          if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
          await db.update(marketplaceBeats).set({ status: input.status }).where(and(eq(marketplaceBeats.id, input.id), eq(marketplaceBeats.producerId, ctx.user.id)));
          return { success: true };
        }),

      deleteBeat: protectedProcedure
        .input(z.object({ id: z.number().int().positive() }))
        .mutation(async ({ ctx, input }) => {
          const db = await getDb();
          if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
          const [beat] = await db.select({ id: marketplaceBeats.id }).from(marketplaceBeats)
            .where(and(eq(marketplaceBeats.id, input.id), eq(marketplaceBeats.producerId, ctx.user.id))).limit(1);
          if (!beat) throw new TRPCError({ code: "NOT_FOUND", message: "Beat not found." });
          const [sale] = await db.select({ id: beatSales.id }).from(beatSales).where(eq(beatSales.beatId, beat.id)).limit(1);
          if (sale) throw new TRPCError({ code: "CONFLICT", message: "This beat has sales and cannot be permanently deleted. Archive it instead." });
          await db.delete(beatLicenses).where(eq(beatLicenses.beatId, beat.id));
          await db.delete(marketplaceBeats).where(eq(marketplaceBeats.id, beat.id));
          return { success: true as const, id: beat.id };
        }),

      createProCheckout: protectedProcedure
        .input(z.object({ origin: z.string().url(), interval: z.enum(["month", "year"]).default("month") }))
        .mutation(async ({ ctx, input }) => {
          const membership = await getActiveBeatProducerMembership(ctx.user.id);
          if (membership) return { alreadyActive: true as const, checkoutUrl: null as string | null };
          const stripe = new Stripe(process.env.STRIPE_SECRET_KEY || "");
          const session = await stripe.checkout.sessions.create({
            mode: "subscription", customer_email: ctx.user.email ?? undefined, client_reference_id: String(ctx.user.id),
            metadata: { kind: "beat_producer_pro", user_id: String(ctx.user.id) },
            payment_method_collection: "always",
            subscription_data: input.interval === "year"
              ? { trial_period_days: BEAT_PRO_TRIAL_DAYS, metadata: { kind: "beat_producer_pro", user_id: String(ctx.user.id) } }
              : { metadata: { kind: "beat_producer_pro", user_id: String(ctx.user.id) } },
            line_items: [{ price_data: { currency: "usd", product_data: { name: input.interval === "year" ? "Murder Mitten Beat Pro Annual" : "Murder Mitten Beat Pro Monthly", description: input.interval === "year" ? "$50/year. Unlimited Beat Marketplace uploads and 100% producer marketplace earnings." : "$10/month. Unlimited Beat Marketplace uploads and 100% producer marketplace earnings." }, unit_amount: input.interval === "year" ? BEAT_PRO_ANNUAL_PRICE_CENTS : BEAT_PRO_MONTHLY_PRICE_CENTS, recurring: { interval: input.interval } }, quantity: 1 }],
            success_url: `${input.origin}/beats/producer?pro_success=true&session_id={CHECKOUT_SESSION_ID}`,
            cancel_url: `${input.origin}/beats/producer?pro_canceled=true`,
          });
          if (!session.url) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Stripe did not return a checkout URL" });
          return { alreadyActive: false as const, checkoutUrl: session.url };
        }),

      sales: protectedProcedure.query(async ({ ctx }) => {
        const ledger = await getProducerSettlementLedger(ctx.user.id);
        return {
          sales: ledger.sales,
          totalEarnedCents: ledger.totalEarnedCents,
          pendingCents: ledger.pendingCents,
          availableGrossCents: ledger.availableGrossCents,
          availableCents: ledger.availableCents,
          reservedPayoutCents: ledger.reservedPayoutCents,
          paidOutCents: ledger.paidOutCents,
          nextAvailableAt: ledger.nextAvailableAt,
        };
      }),

      requestPayout: protectedProcedure
        .input(z.object({ amountCents: z.number().int().min(500), paymentMethod: z.enum(["cashapp", "paypal", "zelle"]), paymentHandle: z.string().trim().min(2).max(256) }))
        .mutation(async ({ ctx, input }) => {
          const db = await getDb();
          if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
          const ledger = await getProducerSettlementLedger(ctx.user.id);
          if (input.amountCents > ledger.availableCents) {
            throw new TRPCError({ code: "BAD_REQUEST", message: "Your payout request exceeds settled marketplace earnings. Pending sales become available after Stripe's settlement window." });
          }
          const result = await db.insert(beatPayoutRequests).values({ producerId: ctx.user.id, ...input });
          return { id: Number((result as any)[0]?.insertId ?? (result as any).insertId), availableAfterCents: ledger.availableCents - input.amountCents };
        }),
      myPayouts: protectedProcedure.query(async ({ ctx }) => {
        const db = await getDb();
        if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
        return db.select().from(beatPayoutRequests).where(eq(beatPayoutRequests.producerId, ctx.user.id)).orderBy(desc(beatPayoutRequests.createdAt));
      }),
    }),

    admin: router({
      createProducerProTrialInvite: adminProcedure
        .input(z.object({ origin: z.string().url() }))
        .mutation(async ({ ctx, input }) => {
          const db = await getDb();
          if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
          const token = randomBytes(32).toString("hex");
          const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
          const result = await db.insert(beatProTrialInvites).values({ token, recipientEmail: "shared-link", createdBy: ctx.user.id, expiresAt });
          const inviteId = Number((result as any)[0]?.insertId ?? (result as any).insertId);
          const inviteLink = `${input.origin}/beats/pro-invite/${token}`;
          return { id: inviteId, inviteLink, expiresAt, trialDays: BEAT_PRO_TRIAL_DAYS, annualPriceCents: BEAT_PRO_ANNUAL_PRICE_CENTS };
        }),

      revokeProducerProTrialInvite: adminProcedure
        .input(z.object({ id: z.number().int().positive() }))
        .mutation(async ({ input }) => {
          const db = await getDb();
          if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
          await db.update(beatProTrialInvites).set({ status: "revoked" }).where(and(eq(beatProTrialInvites.id, input.id), eq(beatProTrialInvites.status, "pending")));
          return { success: true as const };
        }),

      setProducerProAccess: adminProcedure
        .input(z.object({ userId: z.number().int().positive(), granted: z.boolean() }))
        .mutation(async ({ ctx, input }) => {
          const db = await getDb();
          if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
          const [target, existing] = await Promise.all([
            db.select({ id: users.id, artistName: users.artistName, name: users.name }).from(users).where(eq(users.id, input.userId)).limit(1),
            db.select().from(beatProducerMemberships).where(eq(beatProducerMemberships.userId, input.userId)).limit(1),
          ]);
          if (!target[0]) throw new TRPCError({ code: "NOT_FOUND", message: "User not found." });
          const targetUser = target[0];
          const now = new Date();
          if (existing[0]) {
            await db.update(beatProducerMemberships).set({
              adminGranted: input.granted,
              adminGrantedAt: input.granted ? now : null,
              adminGrantedBy: input.granted ? ctx.user.id : null,
              status: input.granted ? "active" : (existing[0].stripeSubscriptionId ? existing[0].status : "inactive"),
              currentPeriodEnd: input.granted ? null : existing[0].currentPeriodEnd,
            }).where(eq(beatProducerMemberships.id, existing[0].id));
          } else if (input.granted) {
            await db.insert(beatProducerMemberships).values({
              userId: input.userId,
              status: "active",
              adminGranted: true,
              adminGrantedAt: now,
              adminGrantedBy: ctx.user.id,
            });
          } else {
            return { success: true as const, granted: false };
          }
          await db.insert(notifications).values({
            userId: input.userId,
            type: input.granted ? "beat_pro_granted" : "beat_pro_removed",
            title: input.granted ? "Beat Pro access granted" : "Beat Pro access changed",
            body: input.granted
              ? "Your Beat Pro access is active. Add your direct payment destinations so buyers can pay you from every beat checkout page."
              : "Your administrator-granted Beat Pro access was removed. Any active Stripe subscription remains governed by its billing status.",
            link: "/beats/producer",
          });
          return { success: true as const, granted: input.granted, userName: targetUser.artistName || targetUser.name || "Producer" };
        }),
      platformDirectPayments: adminProcedure.query(async () => {
        const db = await getDb();
        if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
        const rows = await db.select({ request: beatDirectPayments, sale: beatSales, producer: users })
          .from(beatDirectPayments)
          .innerJoin(beatSales, eq(beatSales.id, beatDirectPayments.saleId))
          .leftJoin(users, eq(users.id, beatDirectPayments.producerId))
          .where(eq(beatDirectPayments.confirmationMode, "admin"))
          .orderBy(desc(beatDirectPayments.createdAt));
        return rows.map(({ request, sale, producer }) => ({
          ...request,
          sale,
          producerName: producer?.artistName || producer?.name || "Producer",
        }));
      }),
      resolvePlatformDirectPayment: adminProcedure
        .input(z.object({ id: z.number().int().positive(), action: z.enum(["confirmed", "declined"]), adminNote: z.string().trim().max(512).optional() }))
        .mutation(async ({ ctx, input }) => {
          const db = await getDb();
          if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
          const [request] = await db.select().from(beatDirectPayments)
            .where(and(eq(beatDirectPayments.id, input.id), eq(beatDirectPayments.confirmationMode, "admin"))).limit(1);
          if (!request) throw new TRPCError({ code: "NOT_FOUND", message: "Platform payment request not found." });
          if (request.status !== "submitted") throw new TRPCError({ code: "BAD_REQUEST", message: "Only submitted payments can be confirmed or declined." });
          if (input.action === "confirmed") await fulfillDirectBeatSale(request.saleId, request.producerId);
          await db.update(beatDirectPayments).set({
            status: input.action,
            producerNote: input.adminNote || null,
            confirmedAt: input.action === "confirmed" ? new Date() : null,
            confirmedBy: ctx.user.id,
          }).where(eq(beatDirectPayments.id, request.id));
          const [sale] = await db.select().from(beatSales).where(eq(beatSales.id, request.saleId)).limit(1);
          await db.insert(notifications).values({
            userId: request.buyerId,
            type: input.action === "confirmed" ? "beat_platform_payment_confirmed" : "beat_platform_payment_declined",
            title: input.action === "confirmed" ? "Beat payment confirmed" : "Beat payment needs attention",
            body: input.action === "confirmed"
              ? `Your ${sale?.beatTitleSnapshot || "beat"} license, agreement, and master download are ready in My Orders.`
              : `The payment for ${sale?.beatTitleSnapshot || "your selected beat"} could not be confirmed. ${input.adminNote || "Please contact the team before paying again."}`,
            link: input.action === "confirmed" ? "/account/orders" : "/beats",
          });
          return { success: true as const };
        }),
      payouts: adminProcedure.query(async () => {
        const db = await getDb();
        if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
        return db.select({ request: beatPayoutRequests, producer: users }).from(beatPayoutRequests)
          .leftJoin(users, eq(users.id, beatPayoutRequests.producerId))
          .orderBy(asc(beatPayoutRequests.status), desc(beatPayoutRequests.createdAt));
      }),
      setPayoutStatus: adminProcedure
        .input(z.object({ id: z.number().int().positive(), status: z.enum(["approved", "paid", "rejected", "cancelled"]), adminNote: z.string().trim().max(512).nullable().optional() }))
        .mutation(async ({ ctx, input }) => {
          const db = await getDb();
          if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
          await db.update(beatPayoutRequests).set({ status: input.status, adminNote: input.adminNote ?? null, processedAt: new Date(), processedBy: ctx.user.id })
            .where(eq(beatPayoutRequests.id, input.id));
          return { success: true };
        }),
      adjustProducerWallet: adminProcedure
        .input(z.object({ producerId: z.number().int().positive(), amountCents: z.number().int().min(-10_000_000).max(10_000_000).refine((value) => value !== 0), reason: z.string().trim().min(3).max(512) }))
        .mutation(async ({ ctx, input }) => {
          const db = await getDb();
          if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
          const [producer] = await db.select({ id: users.id }).from(users).where(eq(users.id, input.producerId)).limit(1);
          if (!producer) throw new TRPCError({ code: "NOT_FOUND", message: "Producer account not found." });
          await db.insert(beatWalletAdjustments).values({ producerId: input.producerId, amountCents: input.amountCents, reason: input.reason, adminId: ctx.user.id });
          await db.insert(notifications).values({ userId: input.producerId, type: "beat_wallet_adjustment", title: "Beat wallet updated", body: `${input.amountCents >= 0 ? "A credit" : "A debit"} of $${Math.abs(input.amountCents / 100).toFixed(2)} was applied to your producer wallet.`, link: "/beats/producer" });
          return { success: true as const };
        }),
    }),

    checkout: router({
      claimFree: protectedProcedure
        .input(z.object({ beatId: z.number().int().positive(), licenseId: z.number().int().positive() }))
        .mutation(async ({ ctx, input }) => {
          const db = await getDb();
          if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
          const [beat] = await db.select().from(marketplaceBeats).where(eq(marketplaceBeats.id, input.beatId)).limit(1);
          const [license] = await db.select().from(beatLicenses)
            .where(and(eq(beatLicenses.id, input.licenseId), eq(beatLicenses.beatId, input.beatId), eq(beatLicenses.isActive, true))).limit(1);
          if (!beat || beat.status !== "active" || !license) {
            throw new TRPCError({ code: "NOT_FOUND", message: "This beat or license is no longer available." });
          }
          if (beat.producerId === ctx.user.id) {
            throw new TRPCError({ code: "BAD_REQUEST", message: "You cannot claim your own beat." });
          }
          if (license.priceCents !== 0) {
            throw new TRPCError({ code: "BAD_REQUEST", message: "This license requires payment. Choose the secure checkout option." });
          }
          if (license.code === "exclusive") {
            throw new TRPCError({ code: "BAD_REQUEST", message: "Free exclusive licenses are not supported. Set a non-zero exclusive price." });
          }
          const [producer] = await db.select().from(users).where(eq(users.id, beat.producerId)).limit(1);
          if (!producer) throw new TRPCError({ code: "NOT_FOUND", message: "Producer not found." });
          const split = calculateBeatSaleSplit(0, !!(await getActiveBeatProducerMembership(beat.producerId)));
          const buyerName = ctx.user.artistName || ctx.user.name || "Artist";
          const saleResult = await db.insert(beatSales).values({
            beatId: beat.id,
            licenseId: license.id,
            buyerId: ctx.user.id,
            producerId: beat.producerId,
            buyerName,
            buyerEmail: ctx.user.email ?? null,
            beatTitleSnapshot: beat.title,
            producerNameSnapshot: beat.licenseProducerName || producer.artistName || producer.name || "Producer",
            licenseNameSnapshot: license.name,
            licenseTermsSnapshot: license.terms,
            masterFileKeySnapshot: beat.masterFileKey,
            amountCents: 0,
            ...split,
            stripeCheckoutSessionId: `free_${randomBytes(18).toString("hex")}`,
          });
          const saleId = Number((saleResult as any)[0]?.insertId ?? (saleResult as any).insertId);
          const result = await fulfillDirectBeatSale(saleId, beat.producerId);
          await db.insert(notifications).values({
            userId: ctx.user.id,
            type: "beat_free_license_ready",
            title: "Free beat license ready",
            body: `${beat.title} and its licensing agreement are ready to download in My Orders.`,
            link: "/account/orders",
          });
          return { success: true as const, saleId: result.sale.id, contractId: result.contract.id };
        }),

      create: protectedProcedure
        .input(z.object({ beatId: z.number().int().positive(), licenseId: z.number().int().positive(), origin: z.string().url() }))
        .mutation(async ({ ctx, input }) => {
          const db = await getDb();
          if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
          const [beat] = await db.select().from(marketplaceBeats).where(eq(marketplaceBeats.id, input.beatId)).limit(1);
          const [license] = await db.select().from(beatLicenses).where(and(eq(beatLicenses.id, input.licenseId), eq(beatLicenses.beatId, input.beatId), eq(beatLicenses.isActive, true))).limit(1);
          if (!beat || beat.status !== "active" || !license) throw new TRPCError({ code: "NOT_FOUND", message: "This beat or license is no longer available." });
          if (beat.producerId === ctx.user.id) throw new TRPCError({ code: "BAD_REQUEST", message: "You cannot purchase your own beat." });
          if (license.priceCents === 0) throw new TRPCError({ code: "BAD_REQUEST", message: "This is a free license. Use the free download button instead." });
          const [producer] = await db.select().from(users).where(eq(users.id, beat.producerId)).limit(1);
          if (!producer) throw new TRPCError({ code: "NOT_FOUND", message: "Producer not found." });
          const isPro = !!(await getActiveBeatProducerMembership(beat.producerId));
          const split = calculateBeatSaleSplit(license.priceCents, isPro);
          const buyerName = ctx.user.artistName || ctx.user.name || "Artist";
          const saleResult = await db.insert(beatSales).values({
            beatId: beat.id, licenseId: license.id, buyerId: ctx.user.id, producerId: beat.producerId, buyerName, buyerEmail: ctx.user.email ?? null,
            beatTitleSnapshot: beat.title, producerNameSnapshot: beat.licenseProducerName || producer.artistName || producer.name || "Producer", licenseNameSnapshot: license.name,
            licenseTermsSnapshot: license.terms, masterFileKeySnapshot: beat.masterFileKey, amountCents: license.priceCents, ...split, stripeCheckoutSessionId: `pending_${randomBytes(18).toString("hex")}`,
          });
          const saleId = Number((saleResult as any)[0]?.insertId ?? (saleResult as any).insertId);
          const stripe = new Stripe(process.env.STRIPE_SECRET_KEY || "");
          const session = await stripe.checkout.sessions.create({
            mode: "payment", customer_email: ctx.user.email ?? undefined, client_reference_id: String(ctx.user.id),
            metadata: { kind: "beat_license", sale_id: String(saleId), buyer_id: String(ctx.user.id), beat_id: String(beat.id), license_id: String(license.id) },
            line_items: [{ price_data: { currency: "usd", product_data: { name: `${beat.title} — ${license.name}`, description: `Licensed from ${producer.artistName || producer.name || "Producer"} through Murder Mitten Media` }, unit_amount: license.priceCents }, quantity: 1 }],
            success_url: `${input.origin}/account/orders?beat_success=true&session_id={CHECKOUT_SESSION_ID}`,
            cancel_url: `${input.origin}/beats/${beat.slug}?canceled=true`,
          });
          if (!session.url) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Stripe did not return a checkout URL" });
          await db.update(beatSales).set({ stripeCheckoutSessionId: session.id }).where(eq(beatSales.id, saleId));
          return { checkoutUrl: session.url };
        }),

      createDirectPayment: protectedProcedure
        .input(z.object({ beatId: z.number().int().positive(), licenseId: z.number().int().positive(), provider: beatDirectPaymentProvider }))
        .mutation(async ({ ctx, input }) => {
          const db = await getDb();
          if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
          const [beat] = await db.select().from(marketplaceBeats).where(eq(marketplaceBeats.id, input.beatId)).limit(1);
          const [license] = await db.select().from(beatLicenses).where(and(eq(beatLicenses.id, input.licenseId), eq(beatLicenses.beatId, input.beatId), eq(beatLicenses.isActive, true))).limit(1);
          if (!beat || beat.status !== "active" || !license) throw new TRPCError({ code: "NOT_FOUND", message: "This beat or license is no longer available." });
          if (beat.producerId === ctx.user.id) throw new TRPCError({ code: "BAD_REQUEST", message: "You cannot purchase your own beat." });
          const [producerRows, methodRows] = await Promise.all([
            db.select().from(users).where(eq(users.id, beat.producerId)).limit(1),
            db.select().from(beatProducerDirectPaymentMethods).where(and(
              eq(beatProducerDirectPaymentMethods.producerId, beat.producerId),
              eq(beatProducerDirectPaymentMethods.provider, input.provider),
              eq(beatProducerDirectPaymentMethods.isActive, true),
            )).limit(1),
          ]);
          const producer = producerRows[0];
          const method = methodRows[0];
          if (!producer || !method || !(await getActiveBeatProducerMembership(beat.producerId))) {
            throw new TRPCError({ code: "NOT_FOUND", message: "That producer payment option is not available." });
          }
          const buyerName = ctx.user.artistName || ctx.user.name || "Artist";
          const saleResult = await db.insert(beatSales).values({
            beatId: beat.id, licenseId: license.id, buyerId: ctx.user.id, producerId: beat.producerId, buyerName, buyerEmail: ctx.user.email ?? null,
            beatTitleSnapshot: beat.title, producerNameSnapshot: beat.licenseProducerName || producer.artistName || producer.name || "Producer", licenseNameSnapshot: license.name,
            licenseTermsSnapshot: license.terms, masterFileKeySnapshot: beat.masterFileKey, amountCents: license.priceCents,
            platformFeeCents: 0, producerEarningsCents: license.priceCents, stripeCheckoutSessionId: `direct_${randomBytes(18).toString("hex")}`,
          });
          const saleId = Number((saleResult as any)[0]?.insertId ?? (saleResult as any).insertId);
          const requestResult = await db.insert(beatDirectPayments).values({
            saleId, producerId: beat.producerId, buyerId: ctx.user.id, provider: input.provider,
            destinationSnapshot: method.destination, instructionsSnapshot: method.instructions ?? null,
          });
          const directPaymentId = Number((requestResult as any)[0]?.insertId ?? (requestResult as any).insertId);
          return { directPaymentId, amountCents: license.priceCents, provider: input.provider, destination: method.destination, instructions: method.instructions ?? null };
        }),

      createPlatformPayment: protectedProcedure
        .input(z.object({ beatId: z.number().int().positive(), licenseId: z.number().int().positive(), provider: platformBeatPaymentProvider }))
        .mutation(async ({ ctx, input }) => {
          const db = await getDb();
          if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
          const [beat] = await db.select().from(marketplaceBeats).where(eq(marketplaceBeats.id, input.beatId)).limit(1);
          const [license] = await db.select().from(beatLicenses).where(and(eq(beatLicenses.id, input.licenseId), eq(beatLicenses.beatId, input.beatId), eq(beatLicenses.isActive, true))).limit(1);
          if (!beat || beat.status !== "active" || !license) throw new TRPCError({ code: "NOT_FOUND", message: "This beat or license is no longer available." });
          if (beat.producerId === ctx.user.id) throw new TRPCError({ code: "BAD_REQUEST", message: "You cannot purchase your own beat." });
          if (await getActiveBeatProducerMembership(beat.producerId)) {
            throw new TRPCError({ code: "BAD_REQUEST", message: "This Beat Pro producer accepts payments through the producer payment choices above." });
          }
          const [producer] = await db.select().from(users).where(eq(users.id, beat.producerId)).limit(1);
          if (!producer) throw new TRPCError({ code: "NOT_FOUND", message: "Producer not found." });
          const destination = PLATFORM_BEAT_PAYMENT_DESTINATIONS[input.provider as PlatformBeatPaymentProvider];
          const buyerName = ctx.user.artistName || ctx.user.name || "Artist";
          const split = calculateBeatSaleSplit(license.priceCents, false);
          const saleResult = await db.insert(beatSales).values({
            beatId: beat.id, licenseId: license.id, buyerId: ctx.user.id, producerId: beat.producerId, buyerName, buyerEmail: ctx.user.email ?? null,
            beatTitleSnapshot: beat.title, producerNameSnapshot: beat.licenseProducerName || producer.artistName || producer.name || "Producer", licenseNameSnapshot: license.name,
            licenseTermsSnapshot: license.terms, masterFileKeySnapshot: beat.masterFileKey, amountCents: license.priceCents, ...split,
            stripeCheckoutSessionId: `platform_direct_${randomBytes(18).toString("hex")}`,
          });
          const saleId = Number((saleResult as any)[0]?.insertId ?? (saleResult as any).insertId);
          const requestResult = await db.insert(beatDirectPayments).values({
            saleId, producerId: beat.producerId, buyerId: ctx.user.id, provider: input.provider,
            destinationSnapshot: destination.destination, instructionsSnapshot: destination.instructions, confirmationMode: "admin",
          });
          const directPaymentId = Number((requestResult as any)[0]?.insertId ?? (requestResult as any).insertId);
          return { directPaymentId, amountCents: license.priceCents, provider: input.provider, destination: destination.destination, instructions: destination.instructions, confirmationMode: "admin" as const };
        }),

      submitDirectPayment: protectedProcedure
        .input(z.object({ id: z.number().int().positive(), paymentReference: z.string().trim().max(256).optional() }))
        .mutation(async ({ ctx, input }) => {
          const db = await getDb();
          if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
          const [request] = await db.select().from(beatDirectPayments)
            .where(and(eq(beatDirectPayments.id, input.id), eq(beatDirectPayments.buyerId, ctx.user.id))).limit(1);
          if (!request) throw new TRPCError({ code: "NOT_FOUND", message: "Direct payment request not found." });
          if (request.status !== "awaiting_payment") throw new TRPCError({ code: "BAD_REQUEST", message: "This direct payment has already been submitted." });
          await db.update(beatDirectPayments).set({ status: "submitted", paymentReference: input.paymentReference || null })
            .where(eq(beatDirectPayments.id, request.id));
          const reviewers = request.confirmationMode === "admin"
            ? await db.select({ id: users.id }).from(users).where(eq(users.role, "admin"))
            : [{ id: request.producerId }];
          const [sale] = await db.select().from(beatSales).where(eq(beatSales.id, request.saleId)).limit(1);
          for (const reviewer of reviewers) {
            await db.insert(notifications).values({
              userId: reviewer.id,
              type: request.confirmationMode === "admin" ? "beat_platform_payment_submitted" : "beat_direct_payment_submitted",
              title: "Beat payment needs confirmation",
              body: `${ctx.user.artistName || ctx.user.name || "A buyer"} marked ${sale?.beatTitleSnapshot || "a beat license"} as paid via ${request.provider.replace("_", " ")}.`,
              link: request.confirmationMode === "admin" ? "/admin/beats" : "/beats/producer",
            });
          }
          return { success: true as const };
        }),

      confirm: protectedProcedure
        .input(z.object({ sessionId: z.string().min(10) }))
        .mutation(async ({ ctx, input }) => {
          const stripe = new Stripe(process.env.STRIPE_SECRET_KEY || "");
          const session = await stripe.checkout.sessions.retrieve(input.sessionId);
          if (session.payment_status !== "paid" || session.metadata?.kind !== "beat_license" || session.metadata.buyer_id !== String(ctx.user.id)) {
            throw new TRPCError({ code: "BAD_REQUEST", message: "Beat payment has not been completed." });
          }
          const result = await fulfillBeatSaleFromCheckoutSession(session);
          return { success: true as const, saleId: result?.sale.id, contractId: result?.contract.id };
        }),
    }),

    library: protectedProcedure.query(async ({ ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const rows = await db.select({ sale: beatSales, contract: beatContracts }).from(beatSales)
        .leftJoin(beatContracts, eq(beatContracts.saleId, beatSales.id))
        .where(and(eq(beatSales.buyerId, ctx.user.id), eq(beatSales.status, "paid"))).orderBy(desc(beatSales.paidAt));
      return rows.map(({ sale, contract }) => ({ ...sale, contract }));
    }),

    // Every buyer sees Beat Marketplace purchases here, including payments still
    // awaiting confirmation. Delivery actions remain unavailable until status=paid.
    myOrders: protectedProcedure.query(async ({ ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const rows = await db.select({ sale: beatSales, beat: marketplaceBeats, contract: beatContracts, directPayment: beatDirectPayments })
        .from(beatSales)
        .leftJoin(marketplaceBeats, eq(marketplaceBeats.id, beatSales.beatId))
        .leftJoin(beatContracts, eq(beatContracts.saleId, beatSales.id))
        .leftJoin(beatDirectPayments, eq(beatDirectPayments.saleId, beatSales.id))
        .where(eq(beatSales.buyerId, ctx.user.id))
        .orderBy(desc(beatSales.createdAt));
      return rows.map(({ sale, beat, contract, directPayment }) => ({ ...sale, masterDeliveryStatus: beat?.masterDeliveryStatus || "ready", contract, directPayment }));
    }),

    getDelivery: protectedProcedure
      .input(z.object({ saleId: z.number().int().positive(), asset: z.enum(["master", "contract"]) }))
      .query(async ({ ctx, input }) => {
        const db = await getDb();
        if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
        const [purchase] = await db.select({ sale: beatSales, beat: marketplaceBeats }).from(beatSales)
          .leftJoin(marketplaceBeats, eq(marketplaceBeats.id, beatSales.beatId))
          .where(and(eq(beatSales.id, input.saleId), eq(beatSales.buyerId, ctx.user.id), eq(beatSales.status, "paid"))).limit(1);
        const sale = purchase?.sale;
        if (!sale) throw new TRPCError({ code: "NOT_FOUND", message: "Purchase not found." });
        if (input.asset === "master" && purchase?.beat?.masterDeliveryStatus === "producer_required") {
          throw new TRPCError({ code: "NOT_FOUND", message: "The producer is still preparing the downloadable master. Your license agreement is available now." });
        }
        const contract = input.asset === "contract"
          ? (await db.select({ storageKey: beatContracts.storageKey, contractNumber: beatContracts.contractNumber }).from(beatContracts).where(eq(beatContracts.saleId, sale.id)).limit(1))[0]
          : null;
        const key = input.asset === "master" ? sale.masterFileKeySnapshot : contract?.storageKey;
        if (!key) throw new TRPCError({ code: "NOT_FOUND", message: "Delivery file is not available yet." });
        const safeTitle = sale.beatTitleSnapshot.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "") || "beat";
        const extension = input.asset === "master"
          ? sale.masterFileKeySnapshot.split(".").pop()?.replace(/[^a-z0-9]/gi, "") || "audio"
          : "pdf";
        const filename = input.asset === "master"
          ? `${safeTitle}.${extension}`
          : `${safeTitle}-${contract?.contractNumber || "license"}.${extension}`;
        return { url: await storageGetSignedUrl(key), filename };
      }),
  }),

  // Merch Store
  merch: router({
    products: router({
      getAll: publicProcedure.query(async () => {
        return getAllMerchProducts();
      }),
      getById: publicProcedure
        .input((val: unknown) => {
          const obj = val as any;
          if (typeof obj?.id !== "number") throw new Error("id required");
          return { id: obj.id };
        })
        .query(async ({ input }) => {
          return getMerchProductById(input.id);
        }),
    }),
    cart: router({
      getCart: protectedProcedure.query(async ({ ctx }) => {
        return getUserCartItems(ctx.user.id);
      }),
      addItem: protectedProcedure
        .input((val: unknown) => {
          const obj = val as any;
          if (typeof obj?.productId !== "number") throw new Error("productId required");
          if (typeof obj?.color !== "string") throw new Error("color required");
          if (typeof obj?.size !== "string") throw new Error("size required");
          if (typeof obj?.quantity !== "number") throw new Error("quantity required");
          return { productId: obj.productId, color: obj.color, size: obj.size, quantity: obj.quantity };
        })
        .mutation(async ({ ctx, input }) => {
          return addCartItem({
            userId: ctx.user.id,
            productId: input.productId,
            color: input.color,
            size: input.size,
            quantity: input.quantity,
          });
        }),
      updateQuantity: protectedProcedure
        .input((val: unknown) => {
          const obj = val as any;
          if (typeof obj?.cartItemId !== "number") throw new Error("cartItemId required");
          if (typeof obj?.quantity !== "number") throw new Error("quantity required");
          return { cartItemId: obj.cartItemId, quantity: obj.quantity };
        })
        .mutation(async ({ input }) => {
          return updateCartItem(input.cartItemId, input.quantity);
        }),
      removeItem: protectedProcedure
        .input((val: unknown) => {
          const obj = val as any;
          if (typeof obj?.cartItemId !== "number") throw new Error("cartItemId required");
          return { cartItemId: obj.cartItemId };
        })
        .mutation(async ({ input }) => {
          return removeCartItem(input.cartItemId);
        }),
      clearCart: protectedProcedure.mutation(async ({ ctx }) => {
        return clearUserCart(ctx.user.id);
      }),
    }),
    checkout: router({
      createSession: protectedProcedure
        .input((val: unknown) => {
          const obj = val as any;
          if (!Array.isArray(obj?.items)) throw new Error("items required");
          if (typeof obj?.shippingAddress !== "object") throw new Error("shippingAddress required");
          return {
            items: obj.items as Array<{ productId: number; productName: string; color: string; size: string; quantity: number; price: number }>,
            shippingAddress: obj.shippingAddress as Record<string, any>,
            promoCode: (obj?.promoCode as string) || null,
          };
        })
        .mutation(async ({ ctx, input }) => {
          const stripe = new Stripe(process.env.STRIPE_SECRET_KEY || "");
          const user = ctx.user;

          // Calculate totals
          const subtotalCents = input.items.reduce((sum, item) => sum + item.price * item.quantity, 0);
          
          // Validate promo code server-side
          const promoValidation = await validateFreeShippingPromoCode(input.promoCode, subtotalCents, user.id);
          const freeShippingIsValid = promoValidation.isValid;
          
          const shippingCents = freeShippingIsValid ? 0 : (subtotalCents >= 10000 ? 0 : 399); // Free shipping over $100, else $3.99
          const totalCents = subtotalCents + shippingCents;

          // Create Stripe session
          const session = await stripe.checkout.sessions.create({
            payment_method_types: ["card"],
            mode: "payment",
          customer_email: user.email ?? undefined,
          payment_intent_data: {
            receipt_email: user.email ?? undefined,
          },
          client_reference_id: user.id.toString(),
          metadata: {
            user_id: user.id.toString(),
            customer_email: user.email ?? "",
            customer_name: user.artistName || user.name || "Unknown",
            promo_code: freeShippingIsValid ? (input.promoCode?.toUpperCase() || "") : "",
          },
            line_items: input.items.map((item) => ({
              price_data: {
                currency: "usd",
                product_data: {
                  name: `${item.productName} - ${item.color} / ${item.size}`,
                },
                unit_amount: item.price,
              },
              quantity: item.quantity,
            })),
            shipping_address_collection: {
              allowed_countries: ["US"],
            },
            shipping_options: [
              {
                shipping_rate_data: {
                  type: "fixed_amount",
                  fixed_amount: { amount: shippingCents, currency: "usd" },
                  display_name: shippingCents === 0 ? "Free Shipping" : "Standard Shipping",
                },
              },
            ],
            success_url: `${ctx.req.headers.origin}/order-confirmation?session_id={CHECKOUT_SESSION_ID}`,
            cancel_url: `${ctx.req.headers.origin}/merch?canceled=true`,
            allow_promotion_codes: true,
          });

          // Create order record
          const orderResult = await createOrder({
            userId: user.id,
            stripeCheckoutSessionId: session.id,
            status: "pending",
            subtotalCents,
            shippingCents,
            taxCents: 0,
            totalCents,
            shippingAddress: JSON.stringify(input.shippingAddress),
            items: JSON.stringify(input.items),
            confirmationEmailSent: false,
          });

          return { checkoutUrl: session.url, orderId: (orderResult as any).insertId };
        }),
      getStatus: publicProcedure
        .input((val: unknown) => {
          const obj = val as any;
          if (typeof obj?.sessionId !== "string") throw new Error("sessionId required");
          return { sessionId: obj.sessionId };
        })
        .query(async ({ input }) => {
          const order = await getOrderByStripeSessionId(input.sessionId);
          return order ?? null;
        }),
    }),
    orders: router({
      // Get order by Stripe session ID (for order confirmation page)
      getBySessionId: publicProcedure
        .input((val: unknown) => {
          const obj = val as any;
          if (typeof obj?.sessionId !== "string") throw new Error("sessionId required");
          return { sessionId: obj.sessionId };
        })
        .query(async ({ input }) => {
          const order = await getOrderByStripeSessionId(input.sessionId);
          if (!order) throw new TRPCError({ code: "NOT_FOUND", message: "Order not found" });
          return order;
        }),

      // Get order by ID (with auth check)
      getById: protectedProcedure
        .input((val: unknown) => {
          const obj = val as any;
          if (typeof obj?.orderId !== "number") throw new Error("orderId required");
          return { orderId: obj.orderId };
        })
        .query(async ({ ctx, input }) => {
          const order = await getOrderById(input.orderId);
          if (!order) throw new TRPCError({ code: "NOT_FOUND", message: "Order not found" });
          // Verify ownership
          if (order.userId !== ctx.user.id) {
            throw new TRPCError({ code: "FORBIDDEN", message: "You do not have access to this order" });
          }
          return order;
        }),

      // Get all orders for current user
      getMyOrders: protectedProcedure.query(async ({ ctx }) => {
        return getUserOrders(ctx.user.id);
      }),
    }),
  }),

  // Studios & Locations
  studios: studiosRouter,

  // ─── Admin Shop ───────────────────────────────────────────────
  shop: router({
    // Public: list active products
    getProducts: publicProcedure.query(async () => {
      const products = await getShopProducts(false);
      const withImages = await Promise.all(products.map(async (p) => ({
        ...p,
        images: await getShopProductImages(p.id),
        variants: await getShopVariants(p.id),
      })));
      return withImages;
    }),

    // Public: get single product by slug
    getBySlug: publicProcedure
      .input(z.object({ slug: z.string() }))
      .query(async ({ input }) => {
        const product = await getShopProductBySlug(input.slug);
        if (!product) throw new TRPCError({ code: "NOT_FOUND", message: "Product not found" });
        const images = await getShopProductImages(product.id);
        const variants = await getShopVariants(product.id);
        return { ...product, images, variants };
      }),

    // Public: approved customer reviews and aggregate rating
    getReviews: publicProcedure
      .input(z.object({ productId: z.number().int().positive(), limit: z.number().int().min(1).max(100).optional() }))
      .query(async ({ input }) => {
        const reviews = await getApprovedShopProductReviews(input.productId, input.limit ?? 100);
        const ratingTotal = reviews.reduce((sum, review) => sum + review.rating, 0);
        return {
          reviews,
          count: reviews.length,
          averageRating: reviews.length ? Math.round((ratingTotal / reviews.length) * 10) / 10 : null,
        };
      }),

    // Authenticated customers may review products they purchased in a completed order.
    getMyReview: protectedProcedure
      .input(z.object({ productId: z.number().int().positive() }))
      .query(async ({ ctx, input }) => ({
        review: await getShopProductReviewByUser(input.productId, ctx.user.id),
        eligible: await userHasCompletedOrderForProduct(ctx.user.id, input.productId),
      })),

    submitReview: protectedProcedure
      .input(z.object({
        productId: z.number().int().positive(),
        rating: z.number().int().min(1).max(5),
        title: z.string().trim().max(160).optional(),
        body: z.string().trim().max(4000).optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        const product = await getShopProductById(input.productId);
        if (!product) throw new TRPCError({ code: "NOT_FOUND", message: "Product not found" });
        if (!(await userHasCompletedOrderForProduct(ctx.user.id, input.productId))) {
          throw new TRPCError({ code: "FORBIDDEN", message: "A completed purchase is required to review this product" });
        }
        if (await getShopProductReviewByUser(input.productId, ctx.user.id)) {
          throw new TRPCError({ code: "CONFLICT", message: "You have already submitted a review for this product" });
        }
        await createShopProductReview({
          productId: input.productId,
          userId: ctx.user.id,
          rating: input.rating,
          title: input.title || null,
          body: input.body || null,
          status: "pending",
          verifiedPurchase: true,
        });
        return { submitted: true, status: "pending" as const };
      }),

    // Admin moderation queue for real customer reviews.
    adminGetReviews: adminProcedure.query(async () => listShopProductReviewsForAdmin()),
    adminSetReviewStatus: adminProcedure
      .input(z.object({ id: z.number().int().positive(), status: z.enum(["pending", "approved", "rejected"]) }))
      .mutation(async ({ input }) => {
        await updateShopProductReviewStatus(input.id, input.status);
        return { updated: true };
      }),

    // Admin: list ALL products (including hidden/draft)
    adminGetProducts: adminProcedure.query(async () => {
      const products = await getShopProducts(true);
      const withData = await Promise.all(products.map(async (p) => ({
        ...p,
        images: await getShopProductImages(p.id),
        variants: await getShopVariants(p.id),
      })));
      return withData;
    }),

    // Admin: create product + Stripe sync
    createProduct: adminProcedure
      .input(z.object({
        name: z.string().min(1).max(256),
        subtitle: z.string().max(256).optional(),
        slug: z.string().min(1).max(256),
        description: z.string().optional(),
        price: z.number().int().positive(),  // in cents
        compareAtPrice: z.number().int().positive().optional(),
        category: z.string().max(128).optional(),
        status: z.enum(["draft", "active", "sold_out", "hidden"]).default("draft"),
        featured: z.boolean().default(false),
        sortOrder: z.number().int().default(0),
        badge: z.string().max(128).optional(),
        shippingEstimate: z.string().max(128).optional(),
        seoTitle: z.string().max(256).optional(),
        seoDescription: z.string().optional(),
        variants: z.array(z.object({
          color: z.string(),
          size: z.string(),
          inventoryQty: z.number().int().min(0),
          sku: z.string().optional(),
        })).optional(),
      }))
      .mutation(async ({ input }) => {
        const stripeKey = process.env.STRIPE_SECRET_KEY;
        let stripeProductId: string | undefined;
        let stripePriceId: string | undefined;

        if (stripeKey) {
          const stripe = new Stripe(stripeKey);
          const stripeProduct = await stripe.products.create({
            name: input.name,
            description: input.description ?? undefined,
          });
          stripeProductId = stripeProduct.id;

          const stripePrice = await stripe.prices.create({
            product: stripeProduct.id,
            unit_amount: input.price,
            currency: "usd",
          });
          stripePriceId = stripePrice.id;
        }

        const db = await getDb();
        if (!db) throw new Error("DB not available");
        
        const insertResult = await db.insert(shopProducts).values({
          name: input.name,
          subtitle: input.subtitle ?? null,
          slug: input.slug,
          description: input.description ?? null,
          price: input.price,
          compareAtPrice: input.compareAtPrice ?? null,
          category: input.category ?? null,
          status: input.status,
          featured: input.featured,
          sortOrder: input.sortOrder,
          badge: input.badge ?? null,
          shippingEstimate: input.shippingEstimate ?? null,
          seoTitle: input.seoTitle ?? null,
          seoDescription: input.seoDescription ?? null,
          stripeProductId: stripeProductId ?? null,
          stripePriceId: stripePriceId ?? null,
        });

        const productId = (insertResult as any)[0]?.insertId ?? (insertResult as any).insertId ?? 0;
        if (!productId) throw new Error("Failed to create product");

        // Create variants
        if (input.variants?.length) {
          await Promise.all(input.variants.map(v =>
            upsertShopVariant({ productId, color: v.color, size: v.size, inventoryQty: v.inventoryQty, sku: v.sku ?? null })
          ));
        }

        return { success: true, productId };
      }),

    // Admin: update product (archives old Stripe price if price changed)
    updateProduct: adminProcedure
      .input(z.object({
        id: z.number(),
        name: z.string().min(1).max(256).optional(),
        subtitle: z.string().max(256).optional(),
        slug: z.string().min(1).max(256).optional(),
        description: z.string().optional(),
        price: z.number().int().positive().optional(),
        compareAtPrice: z.number().int().positive().nullable().optional(),
        category: z.string().max(128).optional(),
        status: z.enum(["draft", "active", "sold_out", "hidden"]).optional(),
        featured: z.boolean().optional(),
        sortOrder: z.number().int().optional(),
        badge: z.string().max(128).nullable().optional(),
        shippingEstimate: z.string().max(128).optional(),
        seoTitle: z.string().max(256).optional(),
        seoDescription: z.string().optional(),
        variants: z.array(z.object({
          color: z.string(),
          size: z.string(),
          inventoryQty: z.number().int().min(0),
          sku: z.string().optional(),
        })).optional(),
      }))
      .mutation(async ({ input }) => {
        const existing = await getShopProductById(input.id);
        if (!existing) throw new TRPCError({ code: "NOT_FOUND" });

        const stripeKey = process.env.STRIPE_SECRET_KEY;
        let newStripePriceId: string | undefined;

        // If price changed, archive old Stripe price and create new one
        if (stripeKey && input.price !== undefined && input.price !== existing.price && existing.stripeProductId) {
          const stripe = new Stripe(stripeKey);
          // Archive old price
          if (existing.stripePriceId) {
            await stripe.prices.update(existing.stripePriceId, { active: false }).catch(() => {});
          }
          // Create new price
          const newPrice = await stripe.prices.create({
            product: existing.stripeProductId,
            unit_amount: input.price,
            currency: "usd",
          });
          newStripePriceId = newPrice.id;
          // Also update the Stripe product name if it changed
          if (input.name && input.name !== existing.name) {
            await stripe.products.update(existing.stripeProductId, { name: input.name }).catch(() => {});
          }
        }

        const updateData: Record<string, unknown> = {};
        if (input.name !== undefined) updateData.name = input.name;
        if (input.subtitle !== undefined) updateData.subtitle = input.subtitle;
        if (input.slug !== undefined) updateData.slug = input.slug;
        if (input.description !== undefined) updateData.description = input.description;
        if (input.price !== undefined) updateData.price = input.price;
        if (input.compareAtPrice !== undefined) updateData.compareAtPrice = input.compareAtPrice;
        if (input.category !== undefined) updateData.category = input.category;
        if (input.status !== undefined) updateData.status = input.status;
        if (input.featured !== undefined) updateData.featured = input.featured;
        if (input.sortOrder !== undefined) updateData.sortOrder = input.sortOrder;
        if (input.badge !== undefined) updateData.badge = input.badge;
        if (input.shippingEstimate !== undefined) updateData.shippingEstimate = input.shippingEstimate;
        if (input.seoTitle !== undefined) updateData.seoTitle = input.seoTitle;
        if (input.seoDescription !== undefined) updateData.seoDescription = input.seoDescription;
        if (newStripePriceId) updateData.stripePriceId = newStripePriceId;

        await updateShopProduct(input.id, updateData);

        // Replace variants if provided
        if (input.variants !== undefined) {
          await deleteShopVariantsByProduct(input.id);
          if (input.variants.length > 0) {
            await Promise.all(input.variants.map(v =>
              upsertShopVariant({ productId: input.id, color: v.color, size: v.size, inventoryQty: v.inventoryQty, sku: v.sku ?? null })
            ));
          }
        }

        return { success: true };
      }),

    // Admin: soft delete product
    deleteProduct: adminProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ input }) => {
        await softDeleteShopProduct(input.id);
        return { success: true };
      }),

    // Admin: update product status only
    updateStatus: adminProcedure
      .input(z.object({
        id: z.number(),
        status: z.enum(["draft", "active", "sold_out", "hidden"]),
      }))
      .mutation(async ({ input }) => {
        await updateShopProduct(input.id, { status: input.status });
        return { success: true };
      }),

    // Admin: reorder products
    reorderProducts: adminProcedure
      .input(z.array(z.object({ id: z.number(), sortOrder: z.number() })))
      .mutation(async ({ input }) => {
        await Promise.all(input.map(item => updateShopProduct(item.id, { sortOrder: item.sortOrder })));
        return { success: true };
      }),

    // Admin: duplicate product
    duplicateProduct: adminProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ input }) => {
        const original = await getShopProductById(input.id);
        if (!original) throw new TRPCError({ code: "NOT_FOUND" });
        const originalImages = await getShopProductImages(input.id);
        const originalVariants = await getShopVariants(input.id);

        const newSlug = `${original.slug}-copy-${Date.now()}`;
        const result = await createShopProduct({
          ...original,
          id: undefined as any,
          slug: newSlug,
          name: `${original.name} (Copy)`,
          status: "draft",
          stripeProductId: null,
          stripePriceId: null,
          salesCount: 0,
          deletedAt: null,
          createdAt: undefined as any,
          updatedAt: undefined as any,
        });
        const newProductId = (result as any).insertId as number;

        // Copy images
        await Promise.all(originalImages.map(img =>
          addShopProductImage({
            productId: newProductId,
            url: img.url,
            storageKey: img.storageKey ?? null,
            imageType: img.imageType,
            color: img.color ?? null,
            sortOrder: img.sortOrder,
          })
        ));

        // Copy variants
        await Promise.all(originalVariants.map(v =>
          upsertShopVariant({
            productId: newProductId,
            color: v.color,
            size: v.size,
            inventoryQty: v.inventoryQty,
            sku: v.sku ?? null,
          })
        ));

        return { success: true, productId: newProductId };
      }),

    // Admin: upload product image (base64)
    uploadImage: adminProcedure
      .input(z.object({
        productId: z.number(),
        base64: z.string().max(8_000_000),
        mimeType: z.enum(["image/jpeg", "image/png", "image/webp"]),
        imageType: z.enum(["thumbnail", "front", "back", "size_chart", "gallery"]).default("gallery"),
        color: z.string().max(64).nullable().optional(),
        sortOrder: z.number().int().default(0),
      }))
      .mutation(async ({ input }) => {
        const buffer = Buffer.from(input.base64, "base64");
        if (buffer.length > 6 * 1024 * 1024) {
          throw new TRPCError({ code: "PAYLOAD_TOO_LARGE", message: "Image must be under 6MB" });
        }
        const ext = input.mimeType.split("/")[1];
        const key = `shop/products/${input.productId}/${input.imageType}-${Date.now()}.${ext}`;
        const { url } = await storagePut(key, buffer, input.mimeType);
        await addShopProductImage({
          productId: input.productId,
          url,
          storageKey: key,
          imageType: input.imageType,
          color: input.color ?? null,
          sortOrder: input.sortOrder,
        });
        return { url, key };
      }),

    // Admin: delete product image
    deleteImage: adminProcedure
      .input(z.object({ imageId: z.number() }))
      .mutation(async ({ input }) => {
        await deleteShopProductImage(input.imageId);
        return { success: true };
      }),

    // Admin: update image role, colorway assignment, and gallery order
    updateImageMetadata: adminProcedure
      .input(z.object({
        id: z.number(),
        imageType: z.enum(["thumbnail", "front", "back", "size_chart", "gallery"]).optional(),
        color: z.string().max(64).nullable().optional(),
        sortOrder: z.number().int().min(0).optional(),
      }))
      .mutation(async ({ input }) => {
        const { id, ...data } = input;
        await updateShopProductImageMetadata(id, data);
        return { success: true };
      }),

    // Admin: reorder images
    reorderImages: adminProcedure
      .input(z.array(z.object({ id: z.number(), sortOrder: z.number() })))
      .mutation(async ({ input }) => {
        await Promise.all(input.map(item => updateShopProductImageOrder(item.id, item.sortOrder)));
        return { success: true };
      }),

    // Public: check variant inventory
    checkInventory: publicProcedure
      .input(z.object({ productId: z.number(), color: z.string(), size: z.string() }))
      .query(async ({ input }) => {
        const variant = await getShopVariantInventory(input.productId, input.color, input.size);
        return { inStock: (variant?.inventoryQty ?? 0) > 0, qty: variant?.inventoryQty ?? 0 };
      }),
  }),

  // ─── Golden Wheel ──────────────────────────────────────────────────────────
  goldenWheel: router({
    // Check if the current user is eligible to spin
    getEligibility: protectedProcedure.query(async ({ ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: 'Database unavailable' });
      const eligibility = await db
        .select()
        .from(wheelEligibility)
        .where(eq(wheelEligibility.userId, ctx.user.id))
        .limit(1);
      if (eligibility.length === 0) return { eligible: false, status: null as string | null, spin: null };
      const elig = eligibility[0];
      let spin = null;
      if (elig.status === 'CLAIMED') {
        const spins = await db.select().from(wheelSpins).where(eq(wheelSpins.userId, ctx.user.id)).limit(1);
        spin = spins[0] ?? null;
      }
      return { eligible: elig.status === 'ELIGIBLE', status: elig.status as string, spin };
    }),

    // Get all active prizes (for wheel display)
    getPrizes: publicProcedure.query(async () => {
      const db = await getDb();
      if (!db) return [];
      return db.select().from(wheelPrizes).where(eq(wheelPrizes.enabled, true));
    }),

    // Spin the wheel — atomic, idempotent, inventory-enforced
    spin: protectedProcedure.mutation(async ({ ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: 'Database unavailable' });
      const eligRows = await db
        .select()
        .from(wheelEligibility)
        .where(and(eq(wheelEligibility.userId, ctx.user.id), eq(wheelEligibility.status, 'ELIGIBLE')))
        .limit(1);
      if (eligRows.length === 0) throw new TRPCError({ code: 'FORBIDDEN', message: 'You are not eligible to spin the Golden Wheel.' });
      const elig = eligRows[0];
      const existingSpin = await db.select().from(wheelSpins).where(eq(wheelSpins.userId, ctx.user.id)).limit(1);
      if (existingSpin.length > 0) return { alreadySpun: true, spin: existingSpin[0], prize: null };
      const prizes = await db.select().from(wheelPrizes).where(eq(wheelPrizes.enabled, true));
      const available = prizes.filter(p => p.inventoryLimit === null || (p.remainingInventory ?? 0) > 0);
      if (available.length === 0) throw new TRPCError({ code: 'NOT_FOUND', message: 'No prizes available at this time.' });
      const totalWeight = available.reduce((sum, p) => sum + p.weight, 0);
      let rand = Math.random() * totalWeight;
      let selectedPrize = available[available.length - 1];
      for (const prize of available) { rand -= prize.weight; if (rand <= 0) { selectedPrize = prize; break; } }
      let couponCode: string | null = null;
      let stripeCouponId: string | null = null;
      if (selectedPrize.rewardType === 'stripe_coupon' && selectedPrize.rewardValue) {
        try {
          const stripe = new Stripe(process.env.STRIPE_SECRET_KEY || '');
          const expiryDays = selectedPrize.couponExpiryDays ?? 90;
          const redeemBy = Math.floor(Date.now() / 1000) + expiryDays * 86400;
          const coupon = await stripe.coupons.create({ percent_off: parseFloat(selectedPrize.rewardValue), duration: 'once', redeem_by: redeemBy, name: `Golden Wheel: ${selectedPrize.name}` });
          const promoCode = await stripe.promotionCodes.create({ coupon: coupon.id as string, max_redemptions: 1 } as any);
          couponCode = promoCode.code;
          stripeCouponId = coupon.id;
        } catch (err) { console.error('[GoldenWheel] Failed to create Stripe coupon:', err); }
      } else if (selectedPrize.rewardType !== 'stripe_coupon') {
        couponCode = `GW-${ctx.user.id}-${Date.now().toString(36).toUpperCase()}`;
      }
      if (selectedPrize.inventoryLimit !== null && selectedPrize.remainingInventory !== null) {
        await db.update(wheelPrizes).set({ remainingInventory: Math.max(0, (selectedPrize.remainingInventory ?? 0) - 1) }).where(eq(wheelPrizes.id, selectedPrize.id));
      }
      const spinResult = await db.insert(wheelSpins).values({
        userId: ctx.user.id,
        eligibilityId: elig.id,
        orderId: elig.orderId,
        prizeId: selectedPrize.id,
        prizeNameSnapshot: selectedPrize.name,
        couponCode,
        stripeCouponId,
        status: 'pending_redemption',
      });
      await db.update(wheelEligibility).set({ status: 'CLAIMED', claimedAt: new Date() }).where(eq(wheelEligibility.id, elig.id));
      const newSpin = { id: (spinResult as any).insertId, userId: ctx.user.id, eligibilityId: elig.id, orderId: elig.orderId, prizeId: selectedPrize.id, prizeNameSnapshot: selectedPrize.name, couponCode, stripeCouponId, status: 'pending_redemption' as const, manuallyRedeemed: false, adminNotes: null, createdAt: new Date() };
      return { alreadySpun: false, spin: newSpin, prize: selectedPrize };
    }),

    // Admin sub-router
    admin: router({
      getPrizes: adminProcedure.query(async () => {
        const db = await getDb();
        if (!db) return [];
        return db.select().from(wheelPrizes);
      }),

      upsertPrize: adminProcedure
        .input(z.object({
          id: z.number().optional(),
          name: z.string().min(1),
          description: z.string().optional(),
          weight: z.number().int().min(1).max(1000),
          enabled: z.boolean(),
          rewardType: z.enum(['stripe_coupon', 'promo_service', 'physical_item', 'cash_prize']),
          rewardValue: z.string().optional(),
          inventoryLimit: z.number().int().min(1).optional().nullable(),
          remainingInventory: z.number().int().min(0).optional().nullable(),
          couponExpiryDays: z.number().int().min(1).max(365).optional(),
        }))
        .mutation(async ({ input }) => {
          const db = await getDb();
          if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
          if (input.id) {
            await db.update(wheelPrizes).set({ name: input.name, description: input.description ?? null, weight: input.weight, enabled: input.enabled, rewardType: input.rewardType, rewardValue: input.rewardValue ?? null, inventoryLimit: input.inventoryLimit ?? null, remainingInventory: input.remainingInventory ?? null, couponExpiryDays: input.couponExpiryDays ?? 90 }).where(eq(wheelPrizes.id, input.id));
            return { id: input.id };
          } else {
            const result = await db.insert(wheelPrizes).values({ name: input.name, description: input.description ?? null, weight: input.weight, enabled: input.enabled, rewardType: input.rewardType, rewardValue: input.rewardValue ?? null, inventoryLimit: input.inventoryLimit ?? null, remainingInventory: input.remainingInventory ?? null, couponExpiryDays: input.couponExpiryDays ?? 90 });
            return { id: (result as any).insertId };
          }
        }),

      deletePrize: adminProcedure
        .input(z.object({ id: z.number() }))
        .mutation(async ({ input }) => {
          const db = await getDb();
          if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
          await db.delete(wheelPrizes).where(eq(wheelPrizes.id, input.id));
          return { success: true };
        }),

      getSpins: adminProcedure
        .input(z.object({ page: z.number().int().min(1).default(1), limit: z.number().int().min(1).max(100).default(50) }))
        .query(async ({ input }) => {
          const db = await getDb();
          if (!db) return { spins: [], total: 0 };
          const offset = (input.page - 1) * input.limit;
          const spins = await db
            .select({ spin: wheelSpins, user: { id: users.id, name: users.name, email: users.email, artistName: users.artistName }, prize: wheelPrizes })
            .from(wheelSpins)
            .leftJoin(users, eq(wheelSpins.userId, users.id))
            .leftJoin(wheelPrizes, eq(wheelSpins.prizeId, wheelPrizes.id))
            .orderBy(desc(wheelSpins.createdAt))
            .limit(input.limit)
            .offset(offset);
          return { spins, total: spins.length };
        }),

      updateSpinStatus: adminProcedure
        .input(z.object({ spinId: z.number(), status: z.enum(['pending_redemption', 'redeemed', 'flagged', 'revoked']), adminNotes: z.string().optional(), manuallyRedeemed: z.boolean().optional() }))
        .mutation(async ({ input }) => {
          const db = await getDb();
          if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
          await db.update(wheelSpins).set({ status: input.status, adminNotes: input.adminNotes ?? null, manuallyRedeemed: input.manuallyRedeemed ?? false }).where(eq(wheelSpins.id, input.spinId));
          return { success: true };
        }),

      getOrders: adminProcedure
        .input(z.object({ page: z.number().int().min(1).default(1), limit: z.number().int().min(1).max(100).default(50) }))
        .query(async ({ input }) => {
          const db = await getDb();
          if (!db) return { orders: [], total: 0 };
          const offset = (input.page - 1) * input.limit;
          const orders = await db.select().from(goldenWheelOrders).orderBy(desc(goldenWheelOrders.createdAt)).limit(input.limit).offset(offset);
          return { orders, total: orders.length };
        }),
    }),
  }),
});
export type AppRouter = typeof appRouter;


// ═══════════════════════════════════════════════════════════════════════════════
// STUDIOS ROUTER
// ═══════════════════════════════════════════════════════════════════════════════
