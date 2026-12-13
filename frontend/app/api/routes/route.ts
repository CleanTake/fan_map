import campusServices from "../../../../data/campus-services.json";

export function GET(): Response {
  return Response.json(campusServices.routes);
}
