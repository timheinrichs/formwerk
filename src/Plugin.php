<?php
/**
 * Plugin bootstrap.
 *
 * @package Formwerk
 */

declare( strict_types=1 );

namespace Formwerk;

use Formwerk\Admin\Access;
use Formwerk\Admin\AccessPage;
use Formwerk\Admin\EmailPage;
use Formwerk\Admin\Export;
use Formwerk\Admin\FormsPage;
use Formwerk\Admin\SubmissionsPage;
use Formwerk\Forms\FormRepository;
use Formwerk\Frontend\Controller as FrontendController;
use Formwerk\Frontend\Renderer;
use Formwerk\I18n\Wpml;
use Formwerk\Rest\FormsController;
use Formwerk\Update\Updater;
use Formwerk\Rest\SubmitController;
use Formwerk\Submissions\Handler;
use Formwerk\Submissions\Notifier;
use Formwerk\Submissions\Privacy;
use Formwerk\Submissions\Retention;
use Formwerk\Submissions\Store;
use Formwerk\Rest\SmtpController;
use Formwerk\Smtp\Log;
use Formwerk\Smtp\Mailer;
use Formwerk\Smtp\Settings;
use Formwerk\Smtp\TestMail;

/**
 * Wires the plugin's modules into WordPress.
 */
final class Plugin {

	public const VERSION = '0.7.0';

	/**
	 * Build, change, copy and delete forms. Administrators always; other roles per Admin\Access.
	 */
	public const FORMS_CAP = 'formwerk_edit_forms';

	/**
	 * See, export, resend and delete submissions. Administrators always; other roles per Admin\Access.
	 */
	public const SUBMISSIONS_CAP = 'formwerk_view_submissions';

	/**
	 * Shared instance.
	 *
	 * @var Plugin|null
	 */
	private static ?Plugin $instance = null;

	/**
	 * Whether hooks are already registered.
	 *
	 * @var bool
	 */
	private bool $booted = false;

	/**
	 * Returns the shared instance.
	 */
	public static function instance(): self {
		return self::$instance ??= new self();
	}

	/**
	 * Registers all hooks. Safe to call more than once.
	 */
	public function boot(): void {
		if ( $this->booted ) {
			return;
		}
		$this->booted = true;

		add_action( 'init', array( $this, 'load_textdomain' ) );
		register_deactivation_hook(
			FORMWERK_FILE,
			static function ( $network_wide = false ): void {
				if ( ! $network_wide || ! is_multisite() ) {
					wp_clear_scheduled_hook( Retention::HOOK );
					return;
				}
				// Deactivated for the whole network: every site has its own clean-up event.
				foreach ( get_sites(
					array(
						'fields' => 'ids',
						'number' => 0,
					)
				) as $site_id ) {
					switch_to_blog( (int) $site_id );
					wp_clear_scheduled_hook( Retention::HOOK );
					restore_current_blog();
				}
			}
		);
		add_action( 'plugins_loaded', array( $this, 'register_modules' ) );
	}

	/**
	 * Builds the modules and registers their hooks.
	 */
	public function register_modules(): void {
		$settings = new Settings();
		$log      = new Log();

		$log->register();
		// Also outside wp-admin: REST requests and the front end check these rights too.
		( new Access() )->register();
		( new Mailer( $settings, $log ) )->register();

		$controller = new SmtpController( $settings, $log, new TestMail( $settings, $log ) );
		add_action( 'rest_api_init', array( $controller, 'register_routes' ) );

		$forms = new FormRepository();
		$forms->register();
		( new Wpml() )->register();

		$store = new Store();
		$store->maybe_install();
		$store->register();
		( new Retention( $store ) )->register();
		( new Privacy( $store ) )->register();

		$handler = new Handler( $forms, $store, new Notifier() );
		( new FrontendController( $forms, $handler, new Renderer() ) )->register();

		add_action( 'rest_api_init', array( new FormsController( $forms ), 'register_routes' ) );
		add_action( 'rest_api_init', array( new SubmitController( $handler ), 'register_routes' ) );

		// Also outside wp-admin: WordPress checks for updates in its scheduled tasks.
		( new Updater() )->register();

		if ( is_admin() ) {
			( new FormsPage() )->register();
			( new SubmissionsPage( $store, $forms, $handler ) )->register();
			( new Export( $store, $forms ) )->register();
			( new EmailPage( $settings ) )->register();
			( new AccessPage() )->register();
		}
	}

	/**
	 * Capability for the plugin's settings: email delivery, look of the forms, retention, access.
	 * Forms and submissions use FORMS_CAP and SUBMISSIONS_CAP, which administrators always have.
	 *
	 * Mail settings control where password reset mails go. In a network, a site administrator
	 * could use them to take over other accounts, so only network administrators may change them.
	 */
	public static function capability(): string {
		return is_multisite() ? 'manage_network_options' : 'manage_options';
	}

	/**
	 * Loads translations shipped in /languages.
	 */
	public function load_textdomain(): void {
		load_plugin_textdomain( 'formwerk', false, dirname( plugin_basename( FORMWERK_FILE ) ) . '/languages' );
	}

	/**
	 * Absolute path inside the plugin folder.
	 *
	 * @param string $relative Path relative to the plugin root.
	 */
	public static function path( string $relative = '' ): string {
		return dirname( __DIR__ ) . ( '' === $relative ? '' : '/' . ltrim( $relative, '/' ) );
	}
}
