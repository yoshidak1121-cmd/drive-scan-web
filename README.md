# DriveScan Web

iPhoneのSafariで書類を撮影し、日本語・英語OCR付きPDFを作成、Google Driveへ保存するWebアプリ。

- アプリ： https://yoshidak1121-cmd.github.io/drive-scan-web/
- 設定・使い方： https://yoshidak1121-cmd.github.io/drive-scan-web/guide.html
- 配信：GitHub Pages / GitHub Actions。OpenAI Sitesでの配信は使用しない。

## 使う

1. Safariでアプリを開く。
2. 「書類を撮影」「写真・PDFを追加」または「サンプルで試す」。
3. ページの「補正」で四隅と明るさを調整。「前へ」「後へ」で順番を変更。
4. 「PDFを作成」。初回のOCRでは認識モデルを読み込む。
5. 「共有・Driveアプリに保存」で、iPhoneのDriveアプリへ渡す。Google Cloudの設定なしで使える。
6. アプリから直接Driveへ保存する場合は、以下のOAuth設定を行う。

## Google OAuthの設定

詳細は [設定ガイド](public/guide.html) に記載。

1. Google Cloud Consoleでプロジェクトを作成。
2. Google Drive APIを有効化。
3. Google Auth Platformで同意画面を設定し、「外部」「テスト」として使用するアカウントをテストユーザーに追加。
4. データアクセスに `https://www.googleapis.com/auth/drive.file` を設定。
5. OAuthクライアントを **ウェブアプリケーション** として作成。
6. 承認済みJavaScript生成元： **`https://yoshidak1121-cmd.github.io`**。リポジトリのパスは付けない。
7. リダイレクトURIは、このGoogle Identity Servicesのポップアップ方式では不要。
8. クライアントIDをアプリ右上の「設定」に入力。クライアントシークレットは不要で、使用・保存しない。

各利用者が自分のGoogleアカウントで同意し、マイドライブ / DriveScanへ保存する。テスト状態では各利用者をテストユーザーに追加する。
クライアントIDはブラウザーのlocalStorage、アクセストークンは実行中のメモリだけに保存。トークン失効時は利用者の操作で再接続する。

## 主な機能

- カメラ入力、写真・PDF取り込み、複数ページの結合。
- 四隅指定による遠近補正、明るさ・コントラスト・白黒、90度回転。
- ページの並べ替え・削除、補正前の元画像への復元。
- Tesseract.jsによる日本語・英語の端末内OCR。認識した行を修正可能。
- pdf-libと日本語フォントを使った検索・コピー用テキスト付きPDF。画質3段階。
- qpdf WASMを使用したAES-256パスワード設定。独自暗号方式は使用しない。
- 下書きをIndexedDBへ保存し、再読み込み時に復元。
- iOS共有、PDFダウンロード、Google Driveの直接保存。
- ホーム画面追加用マニフェスト、アプリシェルのキャッシュ。

## 制約

- 1文書30ページ、1入力ファイル25MB。対応上限は端末のメモリ・ブラウザー容量にも依存。
- iOS 17以降Safari・現在の主要ブラウザーを対象に実装。iPhoneカメラ・共有メニュー・ホーム画面起動は実機確認が必要。
- HEICはブラウザーがデコードできる場合のみ。開けない場合はJPEG/PNGを使用。
- PDF取り込みは画像化。署名・注釈・フォーム・リンク・正確な用紙寸法を保持しない。パスワード付きPDFの取り込みは未対応。
- OCRは印刷文字向け。手書き・縦書き・表の読み順・認識精度の保証はない。修正は検索テキストのみで、画像上の文字は変わらない。
- Adobe Scanのコード・ブランドは使用しない。自動の書類境界検出、連続自動撮影、本文の直接編集、Word/Excel変換などは未対応。
- PDFパスワードは半角英数字・記号12〜128文字。下書きはそのパスワードで保護されない。
- オフラインは読み込み済みの資材・ブラウザーのキャッシュに依存。初回のOCR・フォント取得とGoogle連携にはネット接続が必要。
- Driveのアップロードはresumableセッションへの一括PUT。同一実行セッションの同じPDFでは予約済みファイルIDを再利用し、再試行での重複を抑制。タブを閉じた後の再開キューは未実装。
- Driveの保存先はアプリが作成するフォルダー。既存フォルダー指定・共有ドライブ・Drive文書一覧は未対応。
- GitHub Pagesはソースを非公開にしても通常は公開のページ。同一github.io生成元のアプリとブラウザーの保存領域を共有するため、信頼できる端末で使用する。

## 開発

Node.js 22以降。

```sh
npm ci --ignore-scripts
npm test
npm run build
npm start
```

`http://localhost:4178` で確認。開発用OAuthクライアントを使う場合は、この生成元も別途登録する。
`vendor/` は取得済み資材のローカルキャッシュで追跡しない。OCRモデルとフォント等の取得元・SHA-256は `asset-lock.json` に記録し、ビルド時に照合する。

`main`へのpushでテスト・ビルド・Pages配信を実行する。GitHubリポジトリのSettings → PagesはGitHub Actionsを選択する。

## 検証

現在の検証結果と未確認範囲は [TEST_RESULTS.md](TEST_RESULTS.md) を参照。
Google OAuthと実Drive保存は、実クライアントID・利用者の認証同意が必要。未設定の状態で成功済みとは扱わない。

## プライバシー・ライセンス

書類は端末内で処理し、明示的な保存・共有までアプリから外部送信しない。[プライバシー](public/privacy.html)を参照。
依存ライブラリとフォントのライセンスはビルド出力 `THIRD_PARTY_NOTICES.txt` に同梱。
