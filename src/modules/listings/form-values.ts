import { toMoneyInput } from '@/lib/br/money'
import type { ListingInput } from '@/schemas/listings'
import { adSubtitle, costLines, depositText, formatAdMoney, shortCompanyName, yearLabel, type ListingAd, type ListingTerms } from './format'
import type { AdArt } from './ad-render'

// Fora do módulo 'use client' do painel: usado também pela página (servidor).

export function listingToForm(ad: ListingAd): ListingInput {
  return {
    weekly_price: toMoneyInput(ad.weekly_price),
    deposit_amount: ad.listing_id ? toMoneyInput(ad.deposit_amount) : '',
    deposit_installments: String(ad.deposit_installments ?? 1),
    maintenance_by: ad.maintenance_by ?? '',
    insurance_by: ad.insurance_by ?? '',
    notes: ad.notes ?? '',
    active: ad.active ?? true,
  }
}

/** Textos da arte a partir do veículo e das condições. */
export function adArt(ad: ListingAd, terms: ListingTerms): AdArt {
  return {
    companyName: ad.company_name,
    brand: ad.brand,
    model: ad.model,
    year: yearLabel(ad.manufacture_year, ad.model_year),
    subtitle: adSubtitle(ad.base_kind),
    deposit: depositText(terms),
    weekly: formatAdMoney(terms.weekly_price),
    costs: costLines(terms.maintenance_by, terms.insurance_by),
    cta: `Fale com a ${shortCompanyName(ad.company_name)}`,
  }
}
