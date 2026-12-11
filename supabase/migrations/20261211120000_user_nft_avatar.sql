-- Add NFT avatar columns to dsuc.users (issue #271).
-- Both columns are nullable; private to schema dsuc (zero Data API exposure).

ALTER TABLE dsuc.users
  ADD COLUMN nft_avatar_url text
    CHECK (nft_avatar_url IS NULL OR (char_length(nft_avatar_url) <= 2048 AND nft_avatar_url ~* '^https://')),
  ADD COLUMN nft_mint text
    CHECK (nft_mint IS NULL OR nft_mint ~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$');
