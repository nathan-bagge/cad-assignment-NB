import type { APIGatewayProxyEvent, APIGatewayProxyResult } from "aws-lambda";
import { TransactWriteCommand } from "@aws-sdk/lib-dynamodb";
import { actorKey, ddb, movieKey, type Role, tableName } from "../shared/db";
import { isResponse, parseJsonObject, response } from "../shared/http";
import { logRequest } from "../shared/request-logger";

// POST /movies/roles  { movieId, actorId, roleName, roleDescription }
export const handler = async (
  event: APIGatewayProxyEvent
): Promise<APIGatewayProxyResult> => {
  logRequest(event);
  const body = parseJsonObject(event);
  if (isResponse(body)) return body;
  // Validate the request body
  const invalidFields = [
    ...["movieId", "actorId"].filter(
      (f) => !Number.isInteger(body[f]) || (body[f] as number) < 1
    ),
    ...["roleName", "roleDescription"].filter(
      (f) => typeof body[f] !== "string" || body[f] === ""
    ),
  ];
  if (invalidFields.length) {
    return response(400, { message: `Missing or invalid fields: ${invalidFields.join(", ")}` });
  }

  const role: Role = {
    movieId: body.movieId as number,
    actorId: body.actorId as number,
    roleName: body.roleName as string,
    roleDescription: body.roleDescription as string,
  };

  try {
    // Save the role only if the movie and actor exist
    await ddb.send(
      new TransactWriteCommand({
        TransactItems: [
          {
            ConditionCheck: {
              TableName: tableName,
              Key: { PK: movieKey(role.movieId), SK: movieKey(role.movieId) },
              ConditionExpression: "attribute_exists(PK)",
            },
          },
          {
            ConditionCheck: {
              TableName: tableName,
              Key: { PK: actorKey(role.actorId), SK: actorKey(role.actorId) },
              ConditionExpression: "attribute_exists(PK)",
            },
          },
          {
            Put: {
              TableName: tableName,
              Item: { PK: movieKey(role.movieId), SK: actorKey(role.actorId), ...role },
            },
          }
        ],
      })
    );

    return response(201, { message: "Role added", data: role });
  } catch (err) {
    if ((err as Error).name === "TransactionCanceledException") {
      return response(404, {
        message: `Movie ${role.movieId} or actor ${role.actorId} not found`,
      });
    }
    // Log the error to CloudWatch, but don't send its details to the user.
    console.error("DynamoDB error:", err);
    return response(500, { message: "Internal server error" });
  }
};
