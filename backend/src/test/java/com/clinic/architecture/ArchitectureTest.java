package com.clinic.architecture;

import com.tngtech.archunit.core.importer.ImportOption;
import com.tngtech.archunit.junit.AnalyzeClasses;
import com.tngtech.archunit.junit.ArchTest;
import com.tngtech.archunit.lang.ArchRule;
import org.springframework.stereotype.Controller;
import org.springframework.stereotype.Repository;
import org.springframework.stereotype.Service;
import org.springframework.web.bind.annotation.RestController;

import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.classes;
import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;

/**
 * ArchUnit tests enforcing architectural governance, clean layer boundaries,
 * and security constraints across the codebase.
 */
@AnalyzeClasses(packages = "com.clinic", importOptions = ImportOption.DoNotIncludeTests.class)
public class ArchitectureTest {

    /**
     * Rule 1: Controllers must NEVER access Repositories directly.
     * All database operations must pass through domain service transactional boundaries.
     */
    @ArchTest
    public static final ArchRule controllers_must_not_access_repositories =
        noClasses()
            .that().areAnnotatedWith(RestController.class)
            .or().areAnnotatedWith(Controller.class)
            .should().dependOnClassesThat().areAnnotatedWith(Repository.class)
            .because("Controllers must not bypass the Service layer to access repositories directly");

    /**
     * Rule 2: Persistence entities must never leave the domain/persistence layer
     * and must NEVER be exposed as parameters or return values in API controllers.
     */
    @ArchTest
    public static final ArchRule entities_must_not_be_exposed_in_api =
        noClasses()
            .that().resideInAPackage("..api..")
            .should().dependOnClassesThat().resideInAPackage("..domain.entity..")
            .because("API layer must strictly use DTOs and never expose JPA entities to clients");

    /**
     * Rule 3: Layered Architecture - API layer may depend on Service layer,
     * but Persistence must not depend on API.
     */
    @ArchTest
    public static final ArchRule persistence_must_not_depend_on_api =
        noClasses()
            .that().resideInAPackage("..persistence..")
            .should().dependOnClassesThat().resideInAPackage("..api..")
            .because("Persistence layer must be decoupled from REST API controllers and DTOs");

    /**
     * Rule 4: Service naming and annotation convention.
     */
    @ArchTest
    public static final ArchRule services_should_be_annotated =
        classes()
            .that().haveSimpleNameEndingWith("Service")
            .should().beAnnotatedWith(Service.class)
            .because("Service implementations must be explicitly annotated with @Service");

    /**
     * Rule 5: Repositories should be interfaces.
     */
    @ArchTest
    public static final ArchRule repositories_should_be_interfaces =
        classes()
            .that().haveSimpleNameEndingWith("Repository")
            .should().beInterfaces()
            .because("Spring Data repositories must be declared as interfaces");
}
