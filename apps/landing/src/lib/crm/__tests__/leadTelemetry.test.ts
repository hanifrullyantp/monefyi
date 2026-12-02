import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildLeadUserTelemetry,
  classifyOnboardingStatus,
  normalizePhoneDigits,
  summarizeStrugglingLeads,
} from "@/lib/crm/leadTelemetry";
import { formatDateTimeWib } from "@/lib/utils/format";
import {
  ADMIN_CS_WHATSAPP_DISPLAY,
  ADMIN_CS_WHATSAPP_NUMBER,
  getCustomerSupportReply,
} from "@/lib/services/customerSupportService";

describe("CRM Lead Telemetry & Onboarding Monitoring", () => {
  it("normalizes Indonesian phone numbers consistently", () => {
    assert.equal(normalizePhoneDigits("0821-1234-5163"), "6282112345163");
    assert.equal(normalizePhoneDigits("+62 823 3311 0707"), "6282333110707");
    assert.equal(normalizePhoneDigits("812345"), "62812345");
  });

  it("flags paid users without auth account or never logged in as struggling", () => {
    const noAcc = classifyOnboardingStatus({
      existsInAuth: false,
      hasEverLoggedIn: false,
      estimationsCount: 0,
      projectsCount: 0,
      leadStatus: "won",
      isFree: false,
    });
    assert.equal(noAcc.onboardingStatus, "struggling_no_account");
    assert.equal(noAcc.needsAttention, true);

    const neverLogin = classifyOnboardingStatus({
      existsInAuth: true,
      hasEverLoggedIn: false,
      estimationsCount: 0,
      projectsCount: 0,
      leadStatus: "won",
      isFree: false,
    });
    assert.equal(neverLogin.onboardingStatus, "struggling_never_logged_in");
    assert.equal(neverLogin.needsAttention, true);

    const zeroUsage = classifyOnboardingStatus({
      existsInAuth: true,
      hasEverLoggedIn: true,
      estimationsCount: 0,
      projectsCount: 0,
      leadStatus: "won",
      isFree: false,
    });
    assert.equal(zeroUsage.onboardingStatus, "logged_in_no_usage");
    assert.equal(zeroUsage.needsAttention, true);

    const activePaid = classifyOnboardingStatus({
      existsInAuth: true,
      hasEverLoggedIn: true,
      estimationsCount: 3,
      projectsCount: 1,
      leadStatus: "won",
      isFree: false,
    });
    assert.equal(activePaid.onboardingStatus, "active_user");
    assert.equal(activePaid.needsAttention, false);
  });

  it("summarizes struggling paid and free users accurately", () => {
    const leads = [
      {
        status: "won",
        planTier: "pro",
        amount: 199000,
        userTelemetry: buildLeadUserTelemetry({ existsInAuth: false }, "won", false),
      },
      {
        status: "won",
        planTier: "standard",
        amount: 93000,
        userTelemetry: buildLeadUserTelemetry(
          { existsInAuth: true, hasEverLoggedIn: true, estimationsCount: 0, projectsCount: 0 },
          "won",
          false,
        ),
      },
      {
        status: "free_active",
        planTier: "free",
        amount: 0,
        userTelemetry: buildLeadUserTelemetry(
          { existsInAuth: true, hasEverLoggedIn: false, estimationsCount: 0 },
          "free_active",
          true,
        ),
      },
      {
        status: "free_active",
        planTier: "free",
        amount: 0,
        userTelemetry: buildLeadUserTelemetry(
          { existsInAuth: true, hasEverLoggedIn: true, estimationsCount: 3 },
          "free_active",
          true,
        ),
      },
    ];

    const summary = summarizeStrugglingLeads(leads);
    assert.equal(summary.totalNeedsAttention, 3);
    assert.equal(summary.paidStrugglingLogin, 1);
    assert.equal(summary.paidZeroUsage, 1);
    assert.equal(summary.freeStrugglingLogin, 1);
    assert.equal(summary.freeZeroUsage, 0);
  });

  it("formats dates explicitly in Asia/Jakarta WIB", () => {
    const formatted = formatDateTimeWib("2026-12-01T15:18:08.420036+00:00");
    assert.ok(formatted.full.includes("WIB"));
    assert.ok(formatted.full.includes("2026"));
    assert.ok(formatted.time.includes("22") || formatted.time.includes("22.18") || formatted.time.includes("22:18"));
  });

  it("uses official admin CS phone 082112345163 in Esti chat replies", () => {
    assert.equal(ADMIN_CS_WHATSAPP_NUMBER, "6282112345163");
    assert.equal(ADMIN_CS_WHATSAPP_DISPLAY, "082112345163");

    const queries = [
      "Hubungi admin cs whatsapp",
      "Saya lupa password akun",
      "Gagal login tidak bisa masuk",
      "Apa bedanya paket Standard vs Pro?",
      "Pertanyaan random yang tidak dikenal",
    ];
    for (const q of queries) {
      const reply = getCustomerSupportReply(q);
      const waActions = (reply.suggestedActions || []).filter((a) => a.action === "link_whatsapp");
      assert.ok(waActions.length > 0, `Expected WA action for query: ${q}`);
      for (const act of waActions) {
        assert.ok(act.payload.includes("6282112345163"), `Missing admin CS WA number in: ${act.payload}`);
        assert.ok(!act.payload.includes("6281234567890"), `Found placeholder WA number in: ${act.payload}`);
      }
    }
  });
});

