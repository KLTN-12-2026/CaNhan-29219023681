FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src

COPY BACKEND/NovaPc.Api.csproj BACKEND/
RUN dotnet restore BACKEND/NovaPc.Api.csproj

COPY BACKEND/ BACKEND/
COPY DATABASE/ DATABASE/
COPY AISERVICE/ AISERVICE/
RUN dotnet publish BACKEND/NovaPc.Api.csproj \
    --configuration Release \
    --output /app/publish \
    --no-restore

FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS runtime
WORKDIR /app
COPY --from=build /app/publish/ .

ENV ASPNETCORE_HTTP_PORTS=10000
EXPOSE 10000

ENTRYPOINT ["dotnet", "NovaPc.Api.dll"]
