import type { APIGatewayProxyEvent, APIGatewayProxyResult } from "aws-lambda";
import {
  actorKey,
  movieKey,
  parseId,
  toActor,
  type Actor,
  getItem,
} from "../shared/db";
import { response } from "../shared/http";
import { logRequest } from "../shared/request-logger";

// GET /actors/{actorID}?[movie=movieID]
export const handler = async (
  event: APIGatewayProxyEvent
): Promise<APIGatewayProxyResult> => {
  logRequest(event);

  const actorId = parseId(event.pathParameters?.actorID);
  if (actorId === undefined) {
    return response(400, { message: "actorID must be a positive integer" });
  }

  const movieParam = event.queryStringParameters?.movie;
  const movieId = parseId(movieParam);
  if (movieParam !== undefined && movieId === undefined) {
    return response(400, { message: "movie must be a positive integer" });
  }
  try {
     const actorItem = await getItem(actorKey(actorId), actorKey(actorId));
    if (!actorItem) {
      return response(404, { message: `Actor ${actorId} not found` });
    }
    let actor: Actor & { roleDescription?: string } = toActor(actorItem);
    // Add the actor's role description if a movie ID is given
    if (movieId !== undefined) {
      const role = await getItem(movieKey(movieId), actorKey(actorId));
      if (role) {
        actor = { ...actor, roleDescription: role.roleDescription };
      } else {
        // If no role found, check the movie exists
        const movie = await getItem(movieKey(movieId), movieKey(movieId));
        if (!movie) {
          return response(404, { message: `Movie ${movieId} not found` });
        }
      }
    }
    return response(200, { data: actor });
  } catch (err) {
    // Log the error to CloudWatch, but don't send its details to the user.
    console.error("DynamoDB error:", err);
    return response(500, { message: "Internal server error" });
  }
};
