export const metadata = { 
  title: "サイトマップビジュアライザー",
  description: "Webサイトをクロールしてサイトマップを可視化・エクスポートするツール",
  icons: {
    icon: '/icon.svg',
    apple: '/icon.svg',
  },
};
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ja">
      <body style={{ fontFamily: 'system-ui, sans-serif', margin: 0, padding: 24 }}>
        {children}
      </body>
    </html>
  );
}
