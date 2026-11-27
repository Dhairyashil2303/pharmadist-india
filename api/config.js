module.exports = function handler(req, res) {
  res.status(200).json({
    supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL || "https://yvhijfxqapippxxkmywu.supabase.co",
    supabaseAnonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inl2aGlqZnhxYXBpcHB4eGtteXd1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU3OTAzNDUsImV4cCI6MjExMTM2NjM0NX0.D_vnQfH2xyAWY0RH6eEh4t36Dp2ZRs_LYvMSVtiI8iE"
  });
};
