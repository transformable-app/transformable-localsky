export async function POST() {
  return Response.json(
    { error: 'Starter seed disabled. LocalSky initializes during first administrator setup.' },
    { status: 410 },
  )
}
