import campusServices from "../../../../../data/campus-services.json";

const bookings: Record<string, string> = campusServices.studyRooms;

export async function GET(_request: Request, { params }: { params: Promise<{ studyId: string }> }): Promise<Response> {
  const { studyId } = await params;
  if (!Object.hasOwn(bookings, studyId)) return new Response(null, { status: 404 });
  return Response.redirect(bookings[studyId], 302);
}
