const usdFormatter = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});

export const formatCurrencyAmount = (amount: number) => usdFormatter.format(amount);

export const formatCurrency = (amount: number) =>
  `${formatCurrencyAmount(amount)} (USD) Dólares americanos`;
