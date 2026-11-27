export default function RegisterDisabledPage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F6F8FA] px-4">
      <div className="max-w-md rounded-xl border border-[#E6EBF0] bg-white p-8 text-center">
        <div className="mx-auto mb-3 inline-flex rounded-full bg-[#D94B53]/10 px-3 py-1 text-xs font-bold text-[#D94B53]">
          403 FORBIDDEN
        </div>
        <h1 className="text-lg font-bold text-[#172B3A]">Public Registration Disabled</h1>
        <p className="mt-2 text-sm text-[#69798B]">
          PharmaDist India is a strictly B2B enterprise platform. Accounts are provisioned
          hierarchically via Head Office Admin or Distributor invitations only.
        </p>
      </div>
    </div>
  );
}
