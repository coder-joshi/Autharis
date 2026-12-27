/** Enable each optional discovery feature only when its endpoint is implemented. */
export const features = {
  userinfo: true,
  refreshTokens: true,
  revocation: true,
  endSession: true,
} as const;
