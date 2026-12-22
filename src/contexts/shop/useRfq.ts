"use client";

/* Dependency lists match the provider before this split. Setters and refs are stable. */
/* eslint-disable react-hooks/exhaustive-deps */

import { useCallback, type Dispatch, type MutableRefObject, type SetStateAction } from "react";
import type { ShopConfig } from "@/lib/cms/shop-config/types";
import type { RfqPayload, ShopState } from "@/lib/shop/types";
import { collectLeadContext } from "@/lib/forms/lead-context";
import { getRfqMarket } from "@/lib/shop/market";
import type { ShopContextValue } from "@/contexts/shop/model";

/** Server rejected desiredDate (in the past); the form shows an inline field error. */
export class RfqDateError extends Error {
  constructor() {
    super("date_in_past");
  }
}

/** Server rejected the request with a stable code (and the offending sku when relevant); the page maps it to copy. */
export class RfqSubmitError extends Error {
  constructor(
    readonly code: string,
    readonly sku?: string
  ) {
    super(code);
  }
}

export function useRfq({
  setState,
  shopConfigRef,
  state,
  getLineItems,
  estimatedTotal,
}: {
  setState: Dispatch<SetStateAction<ShopState>>;
  shopConfigRef: MutableRefObject<ShopConfig>;
  state: ShopState;
  getLineItems: ShopContextValue["getLineItems"];
  estimatedTotal: number;
}) {
  const resetRfqStatus = useCallback(() => {
    setState((prev) => ({ ...prev, rfqStatus: "idle", rfqReferenceId: null, rfqOrderId: null }));
  }, []);

  const submitRfq = useCallback(
    async (
      form: Omit<
        RfqPayload,
        "items" | "estimatedTotal" | "countryCode" | "currency" | "officeId"
      >,
      officeId: string | null = null
    ) => {
      if (!shopConfigRef.current.rfq.enabled) {
        throw new Error("Quote requests are disabled");
      }
      // All countries is never a valid quote market.
      const market = getRfqMarket(state.countryCode, state.currency);
      if (!market) {
        throw new Error("Country and currency required");
      }

      let shouldSubmit = true;
      setState((prev) => {
        if (prev.rfqStatus === "submitting") {
          shouldSubmit = false;
          return prev;
        }
        return { ...prev, rfqStatus: "submitting" };
      });
      if (!shouldSubmit) {
        throw new Error("Submission already in progress");
      }

      const lineItems = getLineItems();
      if (lineItems.length === 0) {
        setState((prev) => ({ ...prev, rfqStatus: "error" }));
        throw new Error("Quote list is empty");
      }

      if (lineItems.some((item) => item.unavailable)) {
        setState((prev) => ({ ...prev, rfqStatus: "error" }));
        throw new Error("Unavailable items in quote list");
      }

      const payload: RfqPayload = {
        ...form,
        countryCode: market.countryCode,
        currency: market.currency,
        officeId,
        items: lineItems.map((item) => ({
          productId: item.productId,
          variantId: item.variantId,
          variantName: item.variantName,
          quantity: item.quantity,
          sample: item.sample || undefined,
          saleMode: item.saleMode,
          unitPrice: item.unitPrice,
        })),
        estimatedTotal,
      };

      try {
        const response = await fetch("/api/shop/rfq", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...payload, context: collectLeadContext() }),
        });
        const result = (await response.json()) as {
          referenceId?: string;
          orderId?: string | null;
          error?: string;
          sku?: string;
        };
        if (!response.ok) {
          if (result.error === "date_in_past") throw new RfqDateError();
          throw new RfqSubmitError(result.error ?? "invalid", result.sku);
        }
        const referenceId = result.referenceId;
        if (!referenceId) throw new RfqSubmitError("invalid");
        setState((prev) => ({
          ...prev,
          rfqStatus: "success",
          rfqReferenceId: referenceId,
          rfqOrderId: result.orderId ?? null,
          items: [],
          isQuoteModalOpen: false,
        }));
        return referenceId;
      } catch (error) {
        if (error instanceof RfqDateError) {
          setState((prev) => ({ ...prev, rfqStatus: "idle" }));
          throw error;
        }
        setState((prev) => ({ ...prev, rfqStatus: "error" }));
        if (error instanceof RfqSubmitError) throw error;
        throw new Error("Failed to submit RFQ");
      }
    },
    [estimatedTotal, getLineItems, state.countryCode, state.currency]
  );
  return { resetRfqStatus, submitRfq };
}
