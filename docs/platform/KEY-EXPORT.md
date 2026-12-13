# Owner Product Key archive

After an authorized bulk issue, Owner Center shows the generated codes once. Select **Shifrlangan faylga saqlash**, enter and repeat a private passphrase of at least 16 characters, and download the `.encrypted.json` archive. Keep the passphrase separately. SysOne cannot recover a lost passphrase or re-display issued private keys from the database.

To reopen the file, sign in with the `keys.manage` scope and a valid step-up, select **Shifrlangan arxivni ochish**, choose the archive and enter its passphrase. Decryption runs in the browser. The file and passphrase are not posted to the server. Use only a trusted device and close the code sheet after copying the needed keys.

Format v1: JSON fields `schema`, `kdf`, `iterations`, `cipher`, `salt`, `nonce`, `data`. The key is derived with PBKDF2-SHA256, 310,000 iterations, a random 16-byte salt and AES-256-GCM with a random 12-byte nonce. `data` includes the GCM authentication tag. Import rejects malformed, oversized or tampered archives. Archive creation and opening are separate from code issuance and do not consume or revoke a key.
