FROM eclipse-temurin:25-jdk AS build
WORKDIR /app
COPY gradlew build.gradle.kts settings.gradle.kts ./
COPY gradle ./gradle
# Downloads the libraries in a layer of their own, so a code change doesn't repeat it.
RUN ./gradlew dependencies --configuration runtimeClasspath --no-daemon
COPY src/main ./src/main
RUN ./gradlew bootJar --no-daemon

FROM eclipse-temurin:25-jre-alpine
WORKDIR /app
RUN adduser -S app
USER app
COPY --from=build /app/build/libs/*.jar app.jar
EXPOSE 3002
CMD ["java", "-jar", "app.jar"]
