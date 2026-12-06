// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { EstimatorProvider, useEstimator } from "./context";
import { SettingsScreen } from "./screens/Settings";
import { RabDetailScreen } from "./screens/RabDetail";
import type { QuotationRequest } from "../data/types";

afterEach(cleanup);

function RabDetailFixture() {
  const { projects } = useEstimator();
  return <RabDetailScreen project={projects[0]} />;
}

it("SettingsScreen memungkinkan pemilihan profil komersial SE 47 dan basis markup", async () => {
  render(
    <EstimatorProvider host={{}}>
      <SettingsScreen />
    </EstimatorProvider>,
  );

  const swastaBtn = await screen.findByRole("button", { name: /Kontraktor Swasta \/ Turnkey/i });
  fireEvent.click(swastaBtn);

  await waitFor(() => {
    expect((screen.getByLabelText("Overhead persen") as HTMLInputElement).value).toBe("7");
    expect((screen.getByLabelText("Profit persen") as HTMLInputElement).value).toBe("8");
  });

  const boronganBtn = screen.getByRole("button", { name: /Borongan Jasa \/ Tukang Lokal/i });
  fireEvent.click(boronganBtn);

  await waitFor(() => {
    expect((screen.getByLabelText("Overhead persen") as HTMLInputElement).value).toBe("0");
    expect((screen.getByLabelText("Profit persen") as HTMLInputElement).value).toBe("5");
  });

  const rapBasisBtn = screen.getByRole("button", { name: /Dari RAP/i });
  fireEvent.click(rapBasisBtn);
  expect(rapBasisBtn.getAttribute("aria-pressed")).toBe("true");
});

it("RabDetailScreen menampilkan profil SE 47, tombol Harga Saya, dan meneruskan meta komersial saat Buat Penawaran", async () => {
  const onCreateQuotation = vi.fn<(payload: QuotationRequest) => void>();
  render(
    <EstimatorProvider host={{ onCreateQuotation }}>
      <RabDetailFixture />
    </EstimatorProvider>,
  );

  expect(await screen.findByText(/Basis: Biaya Langsung \(SE 47\)/i)).toBeTruthy();
  expect(screen.getByRole("button", { name: /Lengkapi Harga Daerah \(Harga Saya\)/i })).toBeTruthy();

  const quoteBtn = screen.getByRole("button", { name: /Buat penawaran/i });
  fireEvent.click(quoteBtn);

  await waitFor(() => expect(onCreateQuotation).toHaveBeenCalledTimes(1));
  const payload = onCreateQuotation.mock.calls[0][0];
  expect(payload.meta).toBeDefined();
  expect(payload.meta?.isUncalibrated).toBe(true);
  expect(payload.meta?.markupBasis).toBe("direct");
});
