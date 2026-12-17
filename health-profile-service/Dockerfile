FROM eclipse-temurin:25-jdk AS build
WORKDIR /app
COPY gradlew build.gradle.kts settings.gradle.kts ./
COPY gradle ./gradle
COPY src/main ./src/main
# Keeps Gradle and the libraries between builds, so a code change doesn't download them again.
RUN --mount=type=cache,target=/root/.gradle ./gradlew bootJar --no-daemon

FROM eclipse-temurin:25-jre-alpine
WORKDIR /app
RUN adduser -S app
USER app
COPY --from=build /app/build/libs/*.jar app.jar
EXPOSE 3002
CMD ["java", "-jar", "app.jar"]
